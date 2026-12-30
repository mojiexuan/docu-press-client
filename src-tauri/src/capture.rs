use tauri::{WebviewWindow, ipc::Response};

#[cfg(any(target_os = "macos", target_os = "linux", all(test, windows)))]
mod browser;
#[cfg(any(target_os = "macos", target_os = "linux"))]
mod chromium;
#[cfg(desktop)]
mod page;
#[cfg(windows)]
mod webview2;

#[tauri::command]
pub(crate) async fn render_export(
    window: WebviewWindow,
    html: String,
    format: String,
    width: u32,
    scale: u32,
) -> Result<Response, String> {
    if window.label() != "main" || !matches!(format.as_str(), "pdf" | "png") {
        return Err("仅允许主窗口导出 PDF 或 PNG。".into());
    }
    if !(320..=4096).contains(&width) || !(1..=4).contains(&scale) {
        return Err("导出尺寸超出范围。".into());
    }
    #[cfg(windows)]
    {
        webview2::render(window, html, format == "pdf", width, scale)
            .await
            .map(Response::new)
    }
    #[cfg(any(target_os = "macos", target_os = "linux"))]
    {
        chromium::render(html, format == "pdf", width, scale)
            .await
            .map(Response::new)
    }
    #[cfg(not(any(windows, target_os = "macos", target_os = "linux")))]
    {
        let _ = html;
        Err("当前平台暂不支持 PDF 或 PNG 导出。".into())
    }
}
