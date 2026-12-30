use base64::prelude::{BASE64_STANDARD, Engine};
use serde_json::{Value, json};

pub(super) type Output<T> = Result<T, String>;

pub(super) const PAGE_WIDTH: f64 = 210.0 / 25.4;
pub(super) const PAGE_HEIGHT: f64 = 297.0 / 25.4;
pub(super) const MARGIN: f64 = 18.0 / 25.4;

// WebView2 和独立 Chromium 的传输方式不同，文档本身只排版一次。
pub(super) trait Page {
    async fn command(&mut self, method: &'static str, params: Value) -> Output<Value>;
    async fn print(&mut self) -> Output<Vec<u8>>;
}

async fn screenshot(page: &mut impl Page, width: u32, height: u32, scale: u32) -> Output<Vec<u8>> {
    let pixels = u64::from(width) * u64::from(height) * u64::from(scale * scale);
    if pixels > 128_000_000 || height > 512_000 / scale {
        return Err("长图尺寸超出限制，请减小写作宽度或拆分文档。".into());
    }
    let step = (8_000_000 / (width * scale)).min(8192) / scale;
    let mut tiles = Vec::new();
    for top in (0..height).step_by(step as usize) {
        let size = (height - top).min(step);
        let shot = page
            .command(
                "Page.captureScreenshot",
                json!({
                    "format":"png", "fromSurface":true, "captureBeyondViewport":true,
                    "clip":{ "x":0, "y":top, "width":width, "height":size, "scale":1 }
                }),
            )
            .await?;
        let data = shot["data"].as_str().ok_or("截图结果为空。")?;
        tiles.push(BASE64_STANDARD.decode(data).map_err(|e| e.to_string())?);
    }
    tokio::task::spawn_blocking(move || crate::stitch::join(tiles, width * scale, height * scale))
        .await
        .map_err(|e| e.to_string())?
}

pub(super) async fn layout(
    page: &mut impl Page,
    html: String,
    pdf: bool,
    width: u32,
    scale: u32,
) -> Output<Vec<u8>> {
    let tree = page.command("Page.getFrameTree", json!({})).await?;
    let frame = tree["frameTree"]["frame"]["id"]
        .as_str()
        .ok_or("排版页面不可用。")?;
    page.command("Network.enable", json!({})).await?;
    page.command(
        "Network.setBlockedURLs",
        json!({"urls":["http:*","https:*","file:*","ipc:*","ftp:*"]}),
    )
    .await?;
    page.command("Emulation.setDeviceMetricsOverride",
        json!({
            "width": if pdf { ((PAGE_WIDTH - 2.0 * MARGIN) * 96.0) as u32 } else { width }, "height": if pdf { ((PAGE_HEIGHT - 2.0 * MARGIN) * 96.0) as u32 } else { 1 },
            "deviceScaleFactor": if pdf { 1 } else { scale }, "mobile":false,
        }),
    )
    .await?;
    page.command(
        "Emulation.setEmulatedMedia",
        json!({"media":if pdf { "print" } else { "screen" }}),
    )
    .await?;
    // 禁用文档脚本。Runtime.evaluate 只运行随客户端构建的布局代码。
    page.command(
        "Emulation.setScriptExecutionDisabled",
        json!({"value":true}),
    )
    .await?;
    // setDocumentContent 没有 NavigateToString 的 2 MB 限制。正文只作为数据传入。
    page.command(
        "Page.setDocumentContent",
        json!({"frameId":frame,"html":html}),
    )
    .await?;
    let ready = page.command("Runtime.evaluate",
        json!({
            "expression":include_str!("../layout.js"), "awaitPromise":true, "returnByValue":true,
        }),
    )
    .await?;
    if let Some(err) = ready.get("exceptionDetails") {
        let message = err["exception"]["description"]
            .as_str()
            .unwrap_or("排版失败。");
        return Err(message.lines().next().unwrap_or("排版失败。").into());
    }
    let height = ready["result"]["value"]
        .as_u64()
        .and_then(|n| u32::try_from(n).ok())
        .filter(|n| *n > 0)
        .ok_or("无法测量文档高度。")?;
    if pdf {
        page.print().await
    } else {
        screenshot(page, width, height, scale).await
    }
}
