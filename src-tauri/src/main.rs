#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod assets;
mod capture;
mod output;
#[cfg(desktop)]
mod stitch;
mod tree;
mod updates;

use std::path::Path;
use tauri::{Emitter, Manager, WebviewWindow, WebviewWindowBuilder, WindowEvent};

#[tauri::command]
async fn open_settings(window: WebviewWindow) -> tauri::Result<()> {
    if let Some(settings) = window.get_webview_window("settings") {
        return settings.set_focus();
    }
    let config = window
        .config()
        .app
        .windows
        .iter()
        .find(|config| config.label == "settings")
        .ok_or(tauri::Error::WindowNotFound)?;
    let settings = WebviewWindowBuilder::from_config(&window, config)?.build()?;
    window.set_enabled(false)?;
    settings.on_window_event(move |event| {
        if matches!(event, WindowEvent::Destroyed) {
            let _ = window.emit("settings-closed", ());
            let _ = window.set_enabled(true);
            let _ = window.set_focus();
        }
    });
    settings.set_focus()
}

#[tauri::command]
fn open_devtools(window: WebviewWindow) {
    #[cfg(debug_assertions)]
    window.open_devtools();
    #[cfg(not(debug_assertions))]
    let _ = window;
}

fn is_markdown(path: &Path) -> bool {
    path.extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("md") || ext.eq_ignore_ascii_case("markdown"))
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_persisted_scope::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updates::Updates::default())
        // 外链由前端统一确认后再交给系统浏览器。
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            open_settings,
            open_devtools,
            updates::check_update,
            updates::install_update,
            updates::restart_updated_app,
            capture::render_export,
            output::write_export,
            assets::store_image,
            assets::copy_image_assets,
            tree::list_notes,
            tree::note_preview,
            tree::move_item,
            tree::trash_item
        ])
        .run(tauri::generate_context!())
        .expect("DocuPress 启动失败");
}
