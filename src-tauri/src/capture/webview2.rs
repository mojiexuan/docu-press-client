use super::page::{MARGIN, Output, PAGE_HEIGHT, PAGE_WIDTH, Page, layout};
use serde_json::Value;
use std::time::Duration;
use tauri::{
    WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    webview::{NewWindowResponse, PlatformWebview},
};
use tokio::{sync::mpsc, time::timeout};
use webview2_com::{
    CallDevToolsProtocolMethodCompletedHandler,
    Microsoft::Web::WebView2::Win32::{ICoreWebView2_16, ICoreWebView2Environment6},
    PrintToPdfStreamCompletedHandler,
};
use windows::{
    Win32::System::Com::IStream,
    core::{HSTRING, Interface, Result as WinResult},
};

// COM 调用和完成回调都在 WebView2 所属的主线程执行，等待过程不占用 UI 线程。
// 只把结果字节或 JSON 送回异步任务，不跨线程传递 COM 指针。
async fn on_webview<T: Send + 'static>(
    window: &WebviewWindow,
    run: impl FnOnce(PlatformWebview, mpsc::UnboundedSender<Output<T>>) -> WinResult<()>
    + Send
    + 'static,
) -> Output<T> {
    let (tx, mut rx) = mpsc::unbounded_channel();
    window
        .with_webview(move |webview| {
            if let Err(error) = run(webview, tx.clone()) {
                let _ = tx.send(Err(format!("WebView2 排版失败，请检查运行时版本。{error}")));
            }
        })
        .map_err(|e| e.to_string())?;
    rx.recv().await.ok_or("排版窗口已关闭。")?
}

struct WebView<'a>(&'a WebviewWindow);

impl Page for WebView<'_> {
    async fn command(&mut self, method: &'static str, params: Value) -> Output<Value> {
        let params = params.to_string();
        let response = on_webview(self.0, move |wv, tx| {
            let handler =
                CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |ok, json| {
                    let _ = tx.send(
                        ok.map(|_| json)
                            .map_err(|err| format!("{method} 失败。{err}")),
                    );
                    Ok(())
                }));
            // SAFETY: controller 由当前线程的 WebView 持有，字符串在同步调用结束前都有效。
            unsafe {
                let controller = wv.controller();
                let view = controller.CoreWebView2()?;
                if method == "Page.getFrameTree" {
                    // 宿主窗口仍隐藏，但需要让 WebView2 执行合成，避免截图被挂起。
                    controller.SetIsVisible(true)?;
                    view.Settings()?.SetIsWebMessageEnabled(false)?;
                }
                view.CallDevToolsProtocolMethod(
                    &HSTRING::from(method),
                    &HSTRING::from(params),
                    &handler,
                )
            }
        })
        .await?;
        serde_json::from_str(&response).map_err(|err| format!("读取 {method} 响应失败。{err}"))
    }

    async fn print(&mut self) -> Output<Vec<u8>> {
        on_webview(self.0, |wv, tx| {
            let handler = PrintToPdfStreamCompletedHandler::create(Box::new(move |ok, stream| {
                let result = ok
                    .map_err(|e| format!("打印失败。{e}"))
                    .and_then(|_| stream.ok_or_else(|| "打印结果为空。".to_owned()))
                    .and_then(read_stream);
                let _ = tx.send(result);
                Ok(())
            }));
            // SAFETY: 在 WebView2 主线程设置当前窗口的打印参数，所有 COM 转型均检查结果。
            unsafe {
                let settings = wv
                    .environment()
                    .cast::<ICoreWebView2Environment6>()?
                    .CreatePrintSettings()?;
                let margin = MARGIN;
                settings.SetPageWidth(PAGE_WIDTH)?;
                settings.SetPageHeight(PAGE_HEIGHT)?;
                settings.SetMarginTop(margin)?;
                settings.SetMarginBottom(margin)?;
                settings.SetMarginLeft(margin)?;
                settings.SetMarginRight(margin)?;
                settings.SetShouldPrintHeaderAndFooter(false)?;
                settings.SetShouldPrintBackgrounds(true)?;
                wv.controller()
                    .CoreWebView2()?
                    .cast::<ICoreWebView2_16>()?
                    .PrintToPdfStream(&settings, &handler)
            }
        })
        .await
    }
}

fn read_stream(stream: IStream) -> Output<Vec<u8>> {
    let mut bytes = Vec::new();
    let mut buf = [0u8; 32768];
    loop {
        let mut count = 0;
        // SAFETY: IStream 只在回调线程读取，缓冲区容量等于传入长度。
        unsafe { stream.Read(buf.as_mut_ptr().cast(), buf.len() as u32, Some(&mut count)) }
            .ok()
            .map_err(|e| e.to_string())?;
        if count == 0 {
            break;
        }
        bytes.extend_from_slice(&buf[..count as usize]);
    }
    if !bytes.starts_with(b"%PDF-") {
        return Err("WebView2 未能生成 PDF。".into());
    }
    Ok(bytes)
}

pub(super) async fn render(
    main: WebviewWindow,
    html: String,
    pdf: bool,
    width: u32,
    scale: u32,
) -> Output<Vec<u8>> {
    // 使用独立的空白窗口和隐私会话，不加载应用地址，不授予主窗口的 IPC 权限。
    let window = WebviewWindowBuilder::new(
        &main,
        "export-preview",
        WebviewUrl::External("about:blank".parse().unwrap()),
    )
    .visible(false)
    .focused(false)
    .skip_taskbar(true)
    .incognito(true)
    .disable_javascript()
    .devtools(false)
    .on_navigation(|url| url.as_str() == "about:blank")
    .on_new_window(|_, _| NewWindowResponse::Deny)
    .build()
    .map_err(|err| format!("无法创建排版窗口。{err}"))?;
    // Tauri 对初始 about:blank 不执行导航，也不会触发 PageLoadEvent。
    // with_webview 在主线程获取控制器后即可使用现有框架。
    let result = timeout(
        Duration::from_secs(60),
        layout(&mut WebView(&window), html, pdf, width, scale),
    )
    .await;
    let _ = window.destroy();
    result.map_err(|_| "导出超时，请稍后重试。".to_owned())?
}
