use percent_encoding::percent_decode_str;
use std::io::{self, Write};
use std::path::Path;
use tauri::{
    WebviewWindow,
    ipc::{InvokeBody, Request},
};
use tauri_plugin_fs::FsExt;
use tempfile::NamedTempFile;

fn store(path: &Path, data: &[u8]) -> io::Result<()> {
    let format = path
        .extension()
        .and_then(|ext| ext.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    let valid = match format.as_str() {
        "html" => data.starts_with(b"<!doctype html>"),
        "docx" => data.starts_with(b"PK\x03\x04"),
        "pdf" => data.starts_with(b"%PDF-"),
        "png" => data.starts_with(b"\x89PNG\r\n\x1a\n"),
        _ => false,
    };
    if !valid {
        return Err(io::Error::other("文件内容与导出格式不符。"));
    }
    if let Ok(meta) = path.symlink_metadata()
        && (!meta.is_file() || super::assets::redirected(&meta))
    {
        return Err(io::Error::other("导出位置不能是目录或链接。"));
    }
    // 在目标目录完成写入后再替换，渲染失败、空间不足时保留已有文件。
    let parent = path
        .parent()
        .ok_or_else(|| io::Error::other("无效的导出位置。"))?;
    let mut dest = NamedTempFile::new_in(parent)?;
    dest.write_all(data)?;
    dest.as_file().sync_all()?;
    dest.persist(path).map_err(|e| e.error)?;
    Ok(())
}

#[tauri::command(async)]
pub(crate) fn write_export(window: WebviewWindow, request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(data) = request.body() else {
        return Err("没有收到文件内容。".into());
    };
    let name = request
        .headers()
        .get("x-export-path")
        .and_then(|h| h.to_str().ok())
        .and_then(|h| percent_decode_str(h).decode_utf8().ok())
        .ok_or("无效的导出路径。")?;
    let path = Path::new(name.as_ref());
    if window.label() != "main" || !path.is_absolute() || !window.fs_scope().is_allowed(path) {
        return Err("请通过保存对话框选择导出位置。".into());
    }
    store(path, data)
        .map_err(|e| format!("无法写入文件，请检查保存位置或关闭占用该文件的程序。\n{e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn invalid_exports_do_not_clobber_files() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("笔记.PDF");
        std::fs::write(&path, b"previous").unwrap();
        assert!(store(&path, b"").is_err());
        assert!(store(&path, b"PK\x03\x04").is_err());
        assert_eq!(std::fs::read(&path).unwrap(), b"previous");
        assert!(store(&path.with_extension("md"), b"%PDF-1.7").is_err());
        store(&path, b"%PDF-1.7").unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"%PDF-1.7");
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1);
    }
}
