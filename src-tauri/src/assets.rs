use cap_fs_ext::{DirExt, FollowSymlinks, OpenOptionsFollowExt};
use cap_std::fs::{Dir, OpenOptions};
use percent_encoding::percent_decode_str;
use std::{
    fs::Metadata,
    io::{self, Error, ErrorKind, Read, Write},
    path::{Component, Path, PathBuf},
};
use tauri::{
    Manager, WebviewWindow,
    ipc::{InvokeBody, Request},
};
use tauri_plugin_fs::FsExt;

struct ImageName<'a>(&'a str);

impl<'a> ImageName<'a> {
    fn parse(name: &'a str) -> io::Result<Self> {
        if let Some((id, ext)) = name.strip_prefix("image-").and_then(|s| s.rsplit_once('.'))
            && matches!(ext, "png" | "jpg" | "gif" | "webp" | "avif")
            && uuid::Uuid::parse_str(id).is_ok_and(|uuid| uuid.to_string() == id)
        {
            return Ok(Self(name));
        }
        Err(Error::other("图片文件名无效"))
    }

    fn check(&self, data: &[u8]) -> io::Result<()> {
        let valid = match self.0.rsplit('.').next() {
            Some("png") => data.starts_with(b"\x89PNG\r\n\x1a\n"),
            Some("jpg") => data.starts_with(b"\xff\xd8\xff"),
            Some("gif") => data.starts_with(b"GIF87a") || data.starts_with(b"GIF89a"),
            Some("webp") => data.starts_with(b"RIFF") && data.get(8..12) == Some(b"WEBP"),
            Some("avif") => {
                data.get(4..8) == Some(b"ftyp")
                    && matches!(data.get(8..12), Some(b"avif" | b"avis"))
            }
            _ => false,
        };
        if valid {
            Ok(())
        } else {
            Err(Error::other("图片内容与扩展名不匹配"))
        }
    }
}

pub(super) fn redirected(meta: &Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        // FILE_ATTRIBUTE_REPARSE_POINT 同时覆盖符号链接和目录联接。
        meta.file_attributes() & 0x400 != 0
    }
    #[cfg(not(windows))]
    meta.is_symlink()
}

// 静态 fs:scope 与对话框授予的动态访问范围相互独立。
pub(super) fn under_default(root: &Path, path: &Path, canonical: &Path) -> bool {
    path.starts_with(root)
        && root
            .symlink_metadata()
            .is_ok_and(|m| m.is_dir() && !redirected(&m))
        && root
            .canonicalize()
            .is_ok_and(|base| canonical.starts_with(base))
}

fn canonical_document(path: &Path) -> io::Result<PathBuf> {
    if !path.is_absolute()
        || !super::is_markdown(path)
        || path.components().any(|c| matches!(c, Component::ParentDir))
    {
        return Err(Error::other("Markdown 文档路径无效"));
    }
    match path.symlink_metadata() {
        Ok(meta) if meta.is_file() && !redirected(&meta) => {}
        Err(e) if e.kind() == ErrorKind::NotFound => {} // 草稿和另存为目标可尚未创建。
        Err(e) => return Err(e),
        _ => return Err(Error::other("文档不能是目录或链接")),
    }
    Ok(path
        .parent()
        .unwrap()
        .canonicalize()?
        .join(path.file_name().unwrap()))
}

fn document_parent(window: &WebviewWindow, path: &Path) -> io::Result<PathBuf> {
    if window.label() != "main" {
        return Err(Error::other("仅允许主窗口管理文档图片"));
    }
    let scope = window.fs_scope();
    let document = canonical_document(path)?;
    // fs:scope 中的默认笔记目录不在运行时的对话框授权表中。只补充此文档的权限。
    if !scope.is_allowed(&document)
        && let Ok(dir) = window.path().document_dir()
    {
        let root = dir.join("docupress");
        if under_default(&root, path, &document) {
            scope.allow_file(&document).map_err(Error::other)?;
        }
    }
    if !scope.is_allowed(path) || !scope.is_allowed(&document) {
        return Err(Error::other("未授权的 Markdown 文档"));
    }
    Ok(document.parent().unwrap().to_owned())
}

struct Assets {
    dir: Dir,
    path: PathBuf,
}

impl Assets {
    fn open(parent: &Path, create: bool) -> io::Result<Self> {
        let base = Dir::open_ambient_dir(parent, cap_std::ambient_authority())?;
        if create
            && let Err(e) = base.create_dir("assets")
            && e.kind() != ErrorKind::AlreadyExists
        {
            return Err(e);
        }
        let path = parent.join("assets");
        if redirected(&path.symlink_metadata()?) {
            return Err(Error::other("图片目录不能是链接"));
        }
        // 后续以目录句柄为基准访问单个文件，不跟随链接。
        let dir = base.open_dir_nofollow("assets")?;
        Ok(Self { dir, path })
    }

    fn read(&self, name: &ImageName) -> io::Result<Vec<u8>> {
        let meta = self.path.join(name.0).symlink_metadata()?;
        if !meta.is_file() || redirected(&meta) {
            return Err(Error::other("只允许读取普通图片文件"));
        }
        let mut file = self.dir.open_with(
            name.0,
            OpenOptions::new().read(true).follow(FollowSymlinks::No),
        )?;
        let mut data = Vec::new();
        file.read_to_end(&mut data)?;
        Ok(data)
    }

    fn save(&self, name: &ImageName, data: &[u8], allow_identical: bool) -> io::Result<PathBuf> {
        name.check(data)?;
        let path = self.path.join(name.0);
        let mut options = OpenOptions::new();
        options
            .write(true)
            .create_new(true)
            .follow(FollowSymlinks::No);
        let mut file = match self.dir.open_with(name.0, &options) {
            Ok(file) => file,
            Err(e) if allow_identical && e.kind() == ErrorKind::AlreadyExists => {
                if self.read(name)? == data {
                    return Ok(path);
                }
                return Err(Error::other("目标目录存在内容不同的同名图片"));
            }
            Err(e) => return Err(e),
        };
        if let Err(e) = file.write_all(data) {
            drop(file);
            let _ = self.dir.remove_file(name.0);
            return Err(e);
        }
        Ok(path)
    }
}

#[tauri::command(async)]
pub(crate) fn store_image(window: WebviewWindow, request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(data) = request.body() else {
        return Err("需要图片二进制数据".into());
    };
    let header = |key: &str| {
        request
            .headers()
            .get(key)
            .and_then(|h| h.to_str().ok())
            .ok_or("缺少图片信息")
    };
    let document = percent_decode_str(header("x-document")?)
        .decode_utf8()
        .map_err(|e| e.to_string())?;
    let name = ImageName::parse(header("x-image-name")?).map_err(|e| e.to_string())?;
    let path = document_parent(&window, Path::new(document.as_ref()))
        .and_then(|parent| Assets::open(&parent, true))
        .and_then(|assets| assets.save(&name, data, false))
        .map_err(|e| e.to_string())?;
    window
        .fs_scope()
        .allow_file(path)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) async fn copy_image_assets(
    window: WebviewWindow,
    from_document: PathBuf,
    to_document: PathBuf,
    names: Vec<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || -> io::Result<()> {
        let from = document_parent(&window, &from_document)?;
        let to = document_parent(&window, &to_document)?;
        let source = Assets::open(&from, false)?;
        let target = Assets::open(&to, true)?;
        for name in names {
            let name = ImageName::parse(&name)?;
            let path = target.save(&name, &source.read(&name)?, true)?;
            window.fs_scope().allow_file(path).map_err(Error::other)?;
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}

#[cfg(test)]
pub(super) fn link_directory(target: &Path, link: &Path) -> io::Result<()> {
    #[cfg(unix)]
    std::os::unix::fs::symlink(target, link)?;
    #[cfg(windows)]
    {
        // 目录联接无需管理员权限。
        let output = std::process::Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "New-Item -ItemType Junction -Path $env:LINK -Target $env:TARGET -ErrorAction Stop",
            ])
            .env("LINK", link)
            .env("TARGET", target)
            .output()?;
        assert!(output.status.success(), "{output:?}");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    const PNG: &[u8] = b"\x89PNG\r\n\x1a\n";
    const NAME: &str = "image-b29af43e-f0fa-439c-9aa6-fb719157d828.png";

    #[test]
    fn names_and_signatures_must_match() {
        for bad in [
            format!("../{NAME}"),
            NAME.replace("b29a", "B29A"),
            NAME.replace("png", "svg"),
            NAME.replace('-', ""),
            format!("{NAME}.png"),
        ] {
            assert!(ImageName::parse(&bad).is_err());
        }
        for (ext, data) in [
            ("png", PNG),
            ("gif", b"GIF89a"),
            ("jpg", b"\xff\xd8\xff"),
            ("webp", b"RIFF1234WEBP"),
            ("avif", b"\0\0\0\x18ftypavif"),
        ] {
            let file = NAME.replace("png", ext);
            let name = ImageName::parse(&file).unwrap();
            assert!(name.check(data).is_ok());
            assert!(name.check(&data[..data.len() - 1]).is_err());
            assert!(name.check(b"<svg/>").is_err());
        }
        assert!(ImageName::parse(NAME).unwrap().check(b"GIF89a").is_err());
    }

    #[test]
    fn allows_markdown_drafts_but_rejects_invalid_paths() -> io::Result<()> {
        let dir = tempdir()?;
        let draft = dir.path().join("未命名.MD");
        assert_eq!(
            canonical_document(&draft)?,
            dir.path().canonicalize()?.join("未命名.MD")
        );
        std::fs::write(&draft, "")?;
        assert_eq!(canonical_document(&draft)?, draft.canonicalize()?);
        std::fs::create_dir(dir.path().join("folder.md"))?;
        for path in [
            "folder.md",
            "note.txt",
            "../note.md",
            "missing/note.markdown",
        ] {
            assert!(canonical_document(&dir.path().join(path)).is_err());
        }
        assert!(canonical_document(Path::new("relative.md")).is_err());
        Ok(())
    }

    #[test]
    fn saves_once_and_copies_without_overwriting() -> io::Result<()> {
        let from = tempdir()?;
        let to = tempdir()?;
        let name = ImageName::parse(NAME)?;
        assert!(Assets::open(from.path(), false).is_err());
        let source = Assets::open(from.path(), true)?;
        let target = Assets::open(to.path(), true)?;
        assert!(source.save(&name, b"GIF89a", false).is_err());
        let saved = source.save(&name, PNG, false)?;
        assert_eq!(saved, from.path().join("assets").join(NAME));
        assert!(source.save(&name, PNG, false).is_err());
        let copied = target.save(&name, &source.read(&name)?, true)?;
        assert_eq!(target.save(&name, PNG, true)?, copied);
        assert!(target.save(&name, &[PNG, b"extra"].concat(), true).is_err());
        assert_eq!(std::fs::read(copied)?, PNG);
        assert_eq!(std::fs::read(saved)?, PNG);
        Ok(())
    }

    #[test]
    fn rejects_redirected_assets_directory() -> io::Result<()> {
        let doc = tempdir()?;
        let other = tempdir()?;
        let assets = doc.path().join("assets");
        link_directory(other.path(), &assets)?;
        assert!(Assets::open(doc.path(), false).is_err());
        assert!(Assets::open(doc.path(), true).is_err());
        Ok(())
    }

    #[test]
    fn nested_default_drafts_stay_under_the_notebook() -> io::Result<()> {
        let dir = tempdir()?;
        let root = dir.path().join("docupress");
        let nested = root.join("项目/试用");
        std::fs::create_dir_all(&nested)?;
        let doc = nested.join("未命名.md");
        assert!(under_default(&root, &doc, &canonical_document(&doc)?));
        let outside = dir.path().join("other.md");
        assert!(!under_default(&root, &doc, &canonical_document(&outside)?));
        Ok(())
    }
}
