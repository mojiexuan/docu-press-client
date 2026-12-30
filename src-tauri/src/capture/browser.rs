use std::path::{Path, PathBuf};

fn executable(path: &Path) -> bool {
    if !path.is_absolute() || !path.is_file() {
        return false;
    }
    #[cfg(unix)]
    {
        rustix::fs::access(path, rustix::fs::Access::EXEC_OK).is_ok()
    }
    #[cfg(windows)]
    {
        path.extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case("exe"))
    }
}

fn select(
    configured: Option<PathBuf>,
    installed: impl IntoIterator<Item = PathBuf>,
) -> Result<PathBuf, String> {
    if let Some(path) = configured {
        return executable(&path)
            .then_some(path)
            .ok_or_else(|| "请将 DOCUPRESS_CHROMIUM 设为浏览器可执行文件的绝对路径。".into());
    }
    installed.into_iter().find(|path| executable(path)).ok_or_else(|| {
        "未找到 Chrome、Chromium 或 Edge。请安装其中之一，或设置 DOCUPRESS_CHROMIUM 后重启应用。".into()
    })
}

// 只检查已知安装目录，不从笔记目录或 PATH 查找。保留启动器的原始路径。
#[cfg(unix)]
pub(super) fn find() -> Result<PathBuf, String> {
    #[cfg(target_os = "macos")]
    let installed = std::iter::once(PathBuf::from("/Applications"))
        .chain(std::env::home_dir().map(|home| home.join("Applications")))
        .flat_map(|dir| {
            [
                "Google Chrome.app/Contents/MacOS/Google Chrome",
                "Chromium.app/Contents/MacOS/Chromium",
                "Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            ]
            .map(|name| dir.join(name))
        });
    #[cfg(target_os = "linux")]
    let installed = [
        "/usr/bin/google-chrome-stable",
        "/usr/bin/google-chrome",
        "/opt/google/chrome/google-chrome",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
        "/usr/bin/microsoft-edge-stable",
        "/usr/bin/microsoft-edge",
        "/opt/microsoft/msedge/msedge",
        "/snap/bin/chromium",
    ]
    .map(PathBuf::from);
    select(
        std::env::var_os("DOCUPRESS_CHROMIUM").map(PathBuf::from),
        installed,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn explicitly_configured_browser_must_be_an_absolute_executable() {
        let exe = std::env::current_exe().unwrap();
        assert_eq!(select(Some(exe.clone()), []).unwrap(), exe);
        for invalid in [PathBuf::from("chrome"), exe.parent().unwrap().to_path_buf()] {
            let err = select(Some(invalid), [exe.clone()]).unwrap_err();
            assert!(err.contains("DOCUPRESS_CHROMIUM"));
        }
    }

    #[test]
    fn skips_missing_and_non_executable_files() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("browser");
        std::fs::write(&file, b"test").unwrap();
        let missing = dir.path().join("missing");
        assert!(select(None, [missing.clone(), file.clone()]).is_err());
        let exe = std::env::current_exe().unwrap();
        assert_eq!(select(None, [missing, file, exe.clone()]).unwrap(), exe);
    }
}
