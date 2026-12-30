use super::{
    browser,
    page::{MARGIN, Output, PAGE_HEIGHT, PAGE_WIDTH, Page, layout},
};
use base64::prelude::{BASE64_STANDARD, Engine};
use serde_json::{Value, json};
use std::{
    io,
    os::{fd::AsRawFd, unix::net::UnixStream as Socket},
    path::Path,
    process::Stdio,
    time::Duration,
};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    net::UnixStream,
    process::{Child, Command},
    time::timeout,
};

// 每个导出任务独占一个临时配置目录和本地通信管道。既不监听端口，
// 也不连接用户正在使用的浏览器。协议的每条 JSON 消息以 NUL 结尾。
struct Chromium {
    child: Child,
    reader: BufReader<UnixStream>,
    writer: UnixStream,
    session: Option<String>,
    sequence: u64,
}

impl Chromium {
    fn start(executable: &Path, profile: &Path) -> io::Result<Self> {
        let (input, writer) = Socket::pair()?;
        let (output, reader) = Socket::pair()?;
        // 先移到 3、4 以上，避免 dup2 目标覆盖另一个源或保留 CLOEXEC。
        let from_app = rustix::io::fcntl_dupfd_cloexec(&input, 5)?;
        let to_app = rustix::io::fcntl_dupfd_cloexec(&output, 5)?;
        writer.set_nonblocking(true)?;
        reader.set_nonblocking(true)?;
        let writer = UnixStream::from_std(writer)?;
        let reader = BufReader::new(UnixStream::from_std(reader)?);
        let mut data_dir = std::ffi::OsString::from("--user-data-dir=");
        data_dir.push(profile);
        let mut command = Command::new(executable);
        command
            .args([
                "--headless",
                "--remote-debugging-pipe",
                "--no-first-run",
                "--no-default-browser-check",
                "--disable-extensions",
                "--disable-sync",
                "--disable-background-networking",
                "--disable-component-update",
                "--force-color-profile=srgb",
            ])
            .arg(data_dir)
            .arg("about:blank")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .kill_on_drop(true);
        // SAFETY: 只在子进程中使用异步信号安全的 dup2，两个源描述符均由闭包持有。
        unsafe {
            command.pre_exec(move || {
                if libc::dup2(from_app.as_raw_fd(), 3) == -1
                    || libc::dup2(to_app.as_raw_fd(), 4) == -1
                {
                    return Err(io::Error::last_os_error());
                }
                Ok(())
            });
        }
        let child = command.spawn()?;
        Ok(Self {
            child,
            reader,
            writer,
            session: None,
            sequence: 0,
        })
    }

    async fn attach(&mut self) -> Output<()> {
        let target = self
            .command("Target.createTarget", json!({"url":"about:blank"}))
            .await?;
        let response = self
            .command(
                "Target.attachToTarget",
                json!({
                    "targetId": target["targetId"], "flatten": true
                }),
            )
            .await?;
        self.session = Some(
            response["sessionId"]
                .as_str()
                .ok_or("无法创建排版页面。")?
                .into(),
        );
        Ok(())
    }

    async fn close(&mut self) {
        if self.child.try_wait().ok().flatten().is_some() {
            return;
        }
        // 即使上一步的响应超时，也不再读取可能已不完整的消息。
        let graceful = async {
            let _ = self
                .writer
                .write_all(b"{\"id\":0,\"method\":\"Browser.close\"}\0")
                .await;
            let _ = self.writer.shutdown().await;
            let _ = self.child.wait().await;
        };
        if timeout(Duration::from_secs(2), graceful).await.is_err() {
            let _ = self.child.kill().await;
        }
    }
}

fn disconnected(_: io::Error) -> String {
    "无法连接排版进程，请检查 Chrome、Chromium 或 Edge 是否可以正常启动。".into()
}

impl Page for Chromium {
    async fn command(&mut self, method: &'static str, params: Value) -> Output<Value> {
        self.sequence += 1;
        let mut request = json!({"id":self.sequence, "method":method, "params":params});
        if let Some(id) = &self.session {
            request["sessionId"] = Value::String(id.clone());
        }
        let mut bytes = serde_json::to_vec(&request).map_err(|e| e.to_string())?;
        bytes.push(0);
        self.writer.write_all(&bytes).await.map_err(disconnected)?;
        const LIMIT: u64 = 192 * 1024 * 1024;
        loop {
            bytes.clear();
            let n = (&mut self.reader)
                .take(LIMIT)
                .read_until(0, &mut bytes)
                .await
                .map_err(disconnected)?;
            if n == 0 {
                return Err(disconnected(io::ErrorKind::UnexpectedEof.into()));
            }
            if bytes.pop() != Some(0) {
                return Err("排版结果过大，请拆分文档。".into());
            }
            let mut response: Value =
                serde_json::from_slice(&bytes).map_err(|e| format!("无法读取排版结果。{e}"))?;
            // 忽略加载、字体和网络事件，只接收本次调用的回复。
            if response["id"].as_u64() != Some(self.sequence) {
                continue;
            }
            if let Some(error) = response.get("error") {
                return Err(format!("排版失败（{method}）：{}", error["message"]));
            }
            return Ok(response["result"].take());
        }
    }

    async fn print(&mut self) -> Output<Vec<u8>> {
        let result = self.command("Page.printToPDF", json!({
            "paperWidth":PAGE_WIDTH, "paperHeight":PAGE_HEIGHT, "preferCSSPageSize":true,
            "printBackground":true, "displayHeaderFooter":false, "scale":1,
            "marginTop":MARGIN, "marginBottom":MARGIN, "marginLeft":MARGIN, "marginRight":MARGIN
        })).await?;
        let data = result["data"].as_str().ok_or("打印结果为空。")?;
        BASE64_STANDARD.decode(data).map_err(|e| e.to_string())
    }
}

pub(super) async fn render(html: String, pdf: bool, width: u32, scale: u32) -> Output<Vec<u8>> {
    let executable = browser::find()?;
    let profile = tempfile::tempdir().map_err(|e| format!("无法创建临时排版目录。{e}"))?;
    let mut page = Chromium::start(&executable, profile.path())
        .map_err(|e| format!("无法启动排版进程。{e}"))?;
    let result = timeout(Duration::from_secs(60), async {
        page.attach().await?;
        layout(&mut page, html, pdf, width, scale).await
    })
    .await;
    page.close().await;
    result.map_err(|_| "导出超时，请稍后重试。".to_owned())?
}
