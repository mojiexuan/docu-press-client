use super::{
    assets::{redirected, under_default},
    is_markdown,
};
use cap_fs_ext::{DirExt, FollowSymlinks, OpenOptionsFollowExt};
use cap_std::fs::{Dir, OpenOptions};
use std::{
    collections::BTreeMap,
    io::{self, Error, ErrorKind, Read},
    path::{Component, Path, PathBuf},
    time::UNIX_EPOCH,
};
use tauri::{Manager, WebviewWindow, utils::acl::Value};
use tauri_plugin_fs::FsExt;

type Note = BTreeMap<&'static str, Value>;
const PREVIEW_BYTES: u64 = 1536;

fn check_path(path: &Path) -> io::Result<()> {
    if !path.is_absolute()
        || path.components().any(|part| match part {
            Component::ParentDir | Component::CurDir => true,
            #[cfg(windows)]
            Component::Normal(name) => {
                let name = name.to_string_lossy();
                name.ends_with(['.', ' '])
                    || name.contains([':', '*', '?', '"', '<', '>', '|', '/', '\\'])
            }
            _ => false,
        })
    {
        return Err(Error::other("文件路径无效"));
    }
    Ok(())
}

struct Tree {
    root: PathBuf,
    base: PathBuf,
    dir: Dir,
}

struct Entry {
    path: PathBuf,
    // Windows 打开目录时禁止删除共享，Unix 使用目录描述符进行移动。
    _parent: Dir,
}

impl Tree {
    fn open(root: PathBuf) -> io::Result<Self> {
        check_path(&root)?;
        let meta = root.symlink_metadata()?;
        if !meta.is_dir() || redirected(&meta) {
            return Err(Error::other("根目录无效或指向链接"));
        }
        let base = root.canonicalize()?;
        let dir = Dir::open_ambient_dir(&base, cap_std::ambient_authority())?;
        Ok(Self { root, base, dir })
    }

    fn access(&self, window: &WebviewWindow) -> impl Fn(&Path) -> bool + use<> {
        let scope = window.fs_scope();
        let default = window
            .path()
            .document_dir()
            .is_ok_and(|dir| under_default(&dir.join("docupress"), &self.root, &self.base));
        let unrestricted = default && scope.forbidden_patterns().is_empty();
        move |path| {
            if default {
                unrestricted || !scope.is_forbidden(path)
            } else {
                scope.is_allowed(path)
            }
        }
    }

    fn authorized(window: &WebviewWindow, root: PathBuf, paths: &[&Path]) -> io::Result<Self> {
        if window.label() != "main" {
            return Err(Error::other("仅允许主窗口管理文件"));
        }
        let tree = Self::open(root)?;
        let allowed = tree.access(window);
        for path in std::iter::once(tree.root.as_path()).chain(paths.iter().copied()) {
            check_path(path)?;
            if !path.starts_with(&tree.root) || !allowed(path) {
                return Err(Error::other("未授权的文件或目录"));
            }
        }
        Ok(tree)
    }

    fn entry(&self, path: &Path) -> io::Result<Entry> {
        check_path(path)?;
        let relative = path
            .strip_prefix(&self.root)
            .map_err(|_| Error::other("不能操作根目录以外的文件"))?;
        let name = relative
            .file_name()
            .ok_or_else(|| Error::other("不能操作根目录本身"))?;
        let mut parent = self.dir.try_clone()?;
        let mut absolute = self.base.clone();
        for part in relative.parent().unwrap() {
            absolute.push(part);
            if redirected(&absolute.symlink_metadata()?) {
                return Err(Error::other("不能通过链接访问文件"));
            }
            parent = parent.open_dir_nofollow(part)?;
        }
        let folder = absolute.canonicalize()?;
        if !folder.starts_with(&self.base) {
            return Err(Error::other("目录超出了根目录范围"));
        }
        Ok(Entry {
            path: folder.join(name),
            _parent: parent,
        })
    }

    fn source(&self, path: &Path) -> io::Result<(Entry, bool)> {
        let entry = self.entry(path)?;
        let meta = entry.path.symlink_metadata()?;
        if redirected(&meta) || !(meta.is_dir() || meta.is_file() && is_markdown(path)) {
            return Err(Error::other("只能操作 Markdown 文件和普通目录"));
        }
        Ok((entry, meta.is_dir()))
    }

    fn notes(&self, allowed: impl Fn(&Path) -> bool) -> io::Result<Vec<Note>> {
        let mut notes = Vec::new();
        // 保留当前分支的目录句柄，避免深层递归和同时打开所有子目录。
        let mut stack = vec![(
            self.root.clone(),
            self.dir.try_clone()?,
            self.dir.entries()?,
        )];
        while let Some((folder, dir, entries)) = stack.last_mut() {
            let Some(item) = entries.next() else {
                stack.pop();
                continue;
            };
            let Ok(item) = item else { continue };
            let name = item.file_name();
            let Ok(kind) = item.file_type() else { continue };
            if !kind.is_dir() && !(kind.is_file() && is_markdown(Path::new(&name))) {
                continue;
            }
            let Ok(meta) = item.metadata() else { continue };
            #[cfg(windows)]
            if cap_std::fs::MetadataExt::file_attributes(&meta) & 0x400 != 0 {
                continue;
            }
            let path = folder.join(&name);
            if meta.is_symlink() || check_path(&path).is_err() || !allowed(&path) {
                continue;
            }
            if meta.is_dir() {
                if let Ok(child) = dir.open_dir_nofollow(&name)
                    && let Ok(entries) = child.entries()
                {
                    stack.push((path, child, entries));
                }
            } else if meta.is_file()
                && is_markdown(&path)
                && let Some(path) = path.to_str()
            {
                let modified = meta
                    .modified()
                    .ok()
                    .and_then(|t| t.into_std().duration_since(UNIX_EPOCH).ok())
                    .map_or(0, |d| d.as_millis() as i64);
                notes.push(Note::from([
                    ("path", path.to_owned().into()),
                    ("modified", modified.into()),
                ]));
            }
        }
        Ok(notes)
    }

    fn preview(&self, path: &Path) -> io::Result<String> {
        let (entry, directory) = self.source(path)?;
        if directory {
            return Err(Error::other("只能预览 Markdown 文件"));
        }
        let file = entry._parent.open_with(
            entry.path.file_name().unwrap(),
            OpenOptions::new().read(true).follow(FollowSymlinks::No),
        )?;
        let mut bytes = Vec::with_capacity(PREVIEW_BYTES as usize);
        file.take(PREVIEW_BYTES).read_to_end(&mut bytes)?;
        // 截断处可能落在汉字或 emoji 中间。
        if let Err(error) = std::str::from_utf8(&bytes)
            && error.error_len().is_none()
        {
            bytes.truncate(error.valid_up_to());
        }
        Ok(String::from_utf8_lossy(&bytes).into_owned())
    }

    fn move_to(&self, source: &Path, destination: &Path) -> io::Result<()> {
        let (from, directory) = self.source(source)?;
        let to = self.entry(destination)?;
        if !directory && !is_markdown(&to.path) {
            return Err(Error::other("请保留 .md 或 .markdown 扩展名"));
        }
        if from.path == to.path || directory && to.path.starts_with(from.path.canonicalize()?) {
            return Err(Error::other("不能移动到自身或自己的子目录中"));
        }
        match to.path.symlink_metadata() {
            Err(e) if e.kind() == ErrorKind::NotFound => {}
            Err(e) => return Err(e),
            #[cfg(windows)]
            Ok(meta)
                if !redirected(&meta)
                    && from.path.parent() == to.path.parent()
                    && from.path.canonicalize()? == to.path.canonicalize()? => {}
            Ok(_) => return Err(Error::other("目标位置已有同名文件或文件夹")),
        }
        rename_new(&from, &to)
    }
}

// 重名检查也交由系统在移动的同时完成，避免并发创建的文件被替换。
#[cfg(windows)]
fn rename_new(from: &Entry, to: &Entry) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::MoveFileExW;
    let wide = |p: &Path| p.as_os_str().encode_wide().chain([0]).collect::<Vec<_>>();
    let from = wide(&from.path);
    let to = wide(&to.path);
    // SAFETY: 两个缓冲区均以零结尾，调用期间有效。未指定替换或跨卷复制标志。
    if unsafe { MoveFileExW(from.as_ptr(), to.as_ptr(), 0) } == 0 {
        return Err(Error::last_os_error());
    }
    Ok(())
}

#[cfg(any(target_os = "linux", target_vendor = "apple", target_os = "android"))]
fn rename_new(from: &Entry, to: &Entry) -> io::Result<()> {
    use rustix::fs::{RenameFlags, renameat_with};
    renameat_with(
        &from._parent,
        from.path.file_name().unwrap(),
        &to._parent,
        to.path.file_name().unwrap(),
        RenameFlags::NOREPLACE,
    )?;
    Ok(())
}

#[cfg(not(any(
    windows,
    target_os = "linux",
    target_vendor = "apple",
    target_os = "android"
)))]
fn rename_new(_: &Entry, _: &Entry) -> io::Result<()> {
    Err(Error::other("此系统不支持安全移动"))
}

#[tauri::command]
pub(crate) async fn list_notes(window: WebviewWindow, root: PathBuf) -> Result<Vec<Note>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let tree = Tree::authorized(&window, root, &[])?;
        tree.notes(tree.access(&window))
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) async fn note_preview(
    window: WebviewWindow,
    root: PathBuf,
    path: PathBuf,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        Tree::authorized(&window, root, &[&path])?.preview(&path)
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) async fn move_item(
    window: WebviewWindow,
    root: PathBuf,
    source: PathBuf,
    destination: PathBuf,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        Tree::authorized(&window, root, &[&source, &destination])?.move_to(&source, &destination)
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) async fn trash_item(
    window: WebviewWindow,
    root: PathBuf,
    path: PathBuf,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let tree = Tree::authorized(&window, root, &[&path])?;
        let (entry, _) = tree.source(&path)?;
        trash::delete(&entry.path).map_err(Error::other)
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    #[test]
    fn lists_only_authorized_notes_with_original_paths_and_milliseconds() -> io::Result<()> {
        let dir = tempdir()?;
        let root = dir.path();
        let nested = root.join("项目").join("资料");
        let denied = root.join("private");
        fs::create_dir_all(&nested)?;
        fs::create_dir(&denied)?;
        let a = root.join("笔记.MD");
        let b = nested.join("笔记.markdown");
        for file in [
            &a,
            &b,
            &nested.join("file.txt"),
            &denied.join("hidden.md"),
            &root.join("skip.md"),
        ] {
            fs::write(file, "笔记")?;
        }
        let tree = Tree::open(root.into())?;
        let notes = tree.notes(|p| !p.starts_with(&denied) && p != root.join("skip.md"))?;
        assert_eq!(notes.len(), 2);
        for path in [a, b] {
            let modified = path
                .metadata()?
                .modified()?
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_millis() as i64;
            assert!(notes.contains(&Note::from([
                ("path", path.to_str().unwrap().to_owned().into()),
                ("modified", modified.into()),
            ])));
        }
        Ok(())
    }

    #[test]
    fn preview_is_bounded_and_ends_on_a_character_boundary() -> io::Result<()> {
        let dir = tempdir()?;
        let root = dir.path();
        let tree = Tree::open(root.into())?;
        let path = root.join("note.md");
        let prefix = "a".repeat(PREVIEW_BYTES as usize - 1);
        fs::write(&path, format!("{prefix}🚀内容"))?;
        assert_eq!(tree.preview(&path)?, prefix);
        fs::write(&path, "# 文档")?;
        assert_eq!(tree.preview(&path)?, "# 文档");
        fs::create_dir(root.join("folder.md"))?;
        fs::write(root.join("file.txt"), "text")?;
        for invalid in ["file.txt", "folder.md", "../note.md"] {
            assert!(tree.preview(&root.join(invalid)).is_err());
        }
        Ok(())
    }

    #[test]
    fn moves_notes_and_nonempty_directories() -> io::Result<()> {
        let dir = tempdir()?;
        let root = dir.path();
        let tree = Tree::open(root.into())?;
        let folder = root.join("中文");
        let other = root.join("归档");
        let source = root.join("笔记.MD");
        fs::create_dir(&folder)?;
        fs::create_dir(&other)?;
        fs::write(&source, "内容")?;
        tree.move_to(&source, &folder.join("新名.markdown"))?;
        tree.move_to(&folder, &other.join("子目录"))?;
        assert_eq!(
            fs::read_to_string(other.join("子目录/新名.markdown"))?,
            "内容"
        );
        assert!(!folder.exists() && !source.exists());
        Ok(())
    }

    #[test]
    fn rejects_collisions_even_if_destination_appears_after_validation() -> io::Result<()> {
        let dir = tempdir()?;
        let tree = Tree::open(dir.path().into())?;
        let src = dir.path().join("one.md");
        let dst = dir.path().join("two.md");
        fs::write(&src, "one")?;
        let from = tree.entry(&src)?;
        let to = tree.entry(&dst)?;
        fs::write(&dst, "two")?;
        assert!(rename_new(&from, &to).is_err());
        assert!(tree.move_to(&src, &dst).is_err());
        assert_eq!(fs::read_to_string(&src)?, "one");
        assert_eq!(fs::read_to_string(&dst)?, "two");
        Ok(())
    }

    #[test]
    fn validates_both_ends_and_trash_targets() -> io::Result<()> {
        let dir = tempdir()?;
        let root = dir.path().join("notes");
        let folder = root.join("sub");
        fs::create_dir_all(&folder)?;
        let tree = Tree::open(root.clone())?;
        let doc = root.join("doc.md");
        let txt = root.join("file.txt");
        let outside = dir.path().join("outside.md");
        fs::write(&doc, "note")?;
        fs::write(&txt, "text")?;
        fs::write(&outside, "outside")?;
        assert!(!tree.source(&doc)?.1);
        assert!(tree.source(&folder)?.1);
        for bad in [
            &root,
            &outside,
            &root.join("../outside.md"),
            &txt,
            Path::new("doc.md"),
        ] {
            assert!(tree.source(bad).is_err());
            assert!(tree.move_to(&doc, bad).is_err());
        }
        assert!(tree.move_to(&doc, &root.join("new.txt")).is_err());
        assert!(tree.move_to(&doc, &doc).is_err());
        assert!(tree.move_to(&folder, &folder.join("child")).is_err());
        assert!(tree.move_to(&doc, &root.join("missing/note.md")).is_err());
        assert_eq!(fs::read_to_string(doc)?, "note");
        Ok(())
    }

    #[test]
    fn rejects_links_at_root_and_inside_the_tree() -> io::Result<()> {
        let dir = tempdir()?;
        let other = tempdir()?;
        let tree = Tree::open(dir.path().into())?;
        let link = dir.path().join("redirect");
        super::super::assets::link_directory(other.path(), &link)?;
        let doc = dir.path().join("note.md");
        fs::write(&doc, "note")?;
        fs::write(other.path().join("out.md"), "outside")?;
        assert!(Tree::open(link.clone()).is_err());
        assert!(tree.source(&link).is_err());
        assert!(tree.source(&link.join("out.md")).is_err());
        assert!(tree.preview(&link.join("out.md")).is_err());
        assert_eq!(tree.notes(|_| true)?.len(), 1);
        assert!(tree.move_to(&doc, &link.join("anything.md")).is_err());
        assert!(!other.path().join("anything.md").exists());
        Ok(())
    }

    #[cfg(windows)]
    #[test]
    fn windows_case_only_and_stream_names() -> io::Result<()> {
        let dir = tempdir()?;
        let root = dir.path();
        let tree = Tree::open(root.into())?;
        fs::write(root.join("test.md"), "test")?;
        tree.move_to(&root.join("test.md"), &root.join("Test.MD"))?;
        assert_eq!(fs::read_dir(root)?.next().unwrap()?.file_name(), "Test.MD");
        fs::create_dir(root.join("photos"))?;
        tree.move_to(&root.join("photos"), &root.join("Photos"))?;
        assert!(fs::read_dir(root)?.any(|e| e.unwrap().file_name() == "Photos"));
        for name in ["doc.md:hidden.md", "trailing.", "trailing "] {
            assert!(tree.entry(&root.join(name)).is_err());
        }
        Ok(())
    }
}
