use serde_json::{Value, json};
use std::{
    num::NonZeroU32,
    time::{Duration, Instant},
};
use tauri::utils::{config::BundleType, platform::bundle_type};
use tauri::{Manager, WebviewWindow, ipc::Channel};
use tauri_plugin_updater::{Error, RemoteRelease, Update, UpdaterBuilder, UpdaterExt};
use tokio::sync::{Mutex, MutexGuard};

#[cfg(test)]
mod tests;

const DISPLAY_VERSION: &str = env!("DOCUPRESS_DISPLAY_VERSION");
const CODE: u32 = match u32::from_str_radix(env!("DOCUPRESS_VERSION_CODE"), 10) {
    Ok(code) => code,
    Err(_) => panic!("无效的构建号"),
};
const MAX_MANIFEST_SIZE: usize = 1024 * 1024;

// Tauri 验签时会比对完整的 SemVer，包含构建元数据。相同展示版本的不同
// 构建也必须分别签名，避免只篡改未签名的清单 code 就能重放旧安装包。
fn signed_version(version: &str, code: u32) -> String {
    let separator = if version.contains('+') { '.' } else { '+' };
    format!("{version}{separator}{code}")
}

// 插件的 RemoteRelease 会丢弃自定义 code。先读取原始清单，再让插件从同一份
// JSON 选择平台、验证签名并安装，整个检查只发一次请求。
async fn fetch_manifest(endpoint: &str) -> Result<Value, String> {
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        #[allow(deprecated, reason = "与 tauri-plugin-updater 2.14 共用 ring 提供程序")]
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
    let mut response = reqwest::Client::builder()
        .https_only(true)
        .timeout(Duration::from_secs(12))
        .user_agent(concat!("DocuPress/", env!("DOCUPRESS_DISPLAY_VERSION")))
        .build()
        .map_err(|_| "无法初始化更新服务。")?
        .get(endpoint)
        .header(reqwest::header::ACCEPT, "application/json")
        .send()
        .await
        .map_err(|err| check_error(err.into()))?;
    if !response.status().is_success() {
        return Err(check_error(Error::ReleaseNotFound));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|err| check_error(err.into()))?
    {
        if bytes.len() + chunk.len() > MAX_MANIFEST_SIZE {
            return Err("更新清单过大。".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&bytes).map_err(|err| check_error(err.into()))
}

struct Release {
    code: u32,
    version: String,
    update: Update,
}

fn manifest_code(manifest: &Value) -> Result<u32, String> {
    serde_json::from_value::<NonZeroU32>(manifest["code"].clone())
        .map(NonZeroU32::get)
        .map_err(|_| "更新清单缺少有效的数字构建号 code。".into())
}

fn manual_target() -> String {
    let mut target = tauri_plugin_updater::target().unwrap_or_default();
    if matches!(bundle_type(), Some(BundleType::Deb)) {
        target.push_str("-deb");
    }
    target
}

fn lowercase_hex(value: &str, len: usize) -> bool {
    value.len() == len
        && value
            .bytes()
            .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}

// 手动下载与可安装的 Update 分离。只允许本地配置的发布站点及对应平台的完整文件名。
fn manual_update_info(
    config: &Value,
    manifest: &Value,
    current_code: u32,
    target: &str,
) -> Result<Value, String> {
    let code = manifest_code(manifest)?;
    if code <= current_code {
        return Ok(json!({ "currentVersion": DISPLAY_VERSION, "currentCode": current_code }));
    }
    if config["pubkey"] != "" || manifest["platforms"] != json!({}) {
        return Err("当前更新通道不接受无签名安装包。".into());
    }
    let suffix = match target {
        "windows-x86_64" => "x64-setup.exe",
        "windows-aarch64" => "arm64-setup.exe",
        "darwin-x86_64" => "x64.dmg",
        "darwin-aarch64" => "aarch64.dmg",
        "linux-x86_64" => "amd64.AppImage",
        "linux-aarch64" => "aarch64.AppImage",
        "linux-x86_64-deb" => "amd64.deb",
        "linux-aarch64-deb" => "arm64.deb",
        _ => return Err("暂未发布适用于当前系统的安装包。".into()),
    };
    let invalid = "安装包下载信息无效，请稍后再试。";
    let release: RemoteRelease = serde_json::from_value(manifest.clone()).map_err(|_| invalid)?;
    let version = release.version.to_string();
    let root = config["endpoints"][0]
        .as_str()
        .filter(|endpoint| endpoint.starts_with("https://"))
        .and_then(|endpoint| endpoint.strip_suffix("/latest.json"))
        .ok_or(invalid)?;
    let entry = &manifest["downloads"][target];
    let url = entry["url"]
        .as_str()
        .ok_or("暂未发布适用于当前系统的安装包。")?;
    let commit = manifest["commit"].as_str().ok_or(invalid)?;
    let expected = format!("{root}/releases/{code}/{commit}/DocuPress_{version}_{suffix}");
    if !lowercase_hex(commit, 40)
        || (url != expected && url != expected.replace('+', "%2B"))
        || !lowercase_hex(entry["sha256"].as_str().unwrap_or_default(), 64)
        || entry["size"].as_u64().unwrap_or_default() == 0
    {
        return Err(invalid.into());
    }
    Ok(json!({
        "currentVersion": DISPLAY_VERSION,
        "currentCode": current_code,
        "version": version,
        "code": code,
        "notes": release.notes.unwrap_or_default(),
        "canInstall": false,
        "downloadUrl": url,
        "message": "此安装包未签名，请在浏览器下载后手动安装。"
    }))
}

fn resolve_release(
    builder: UpdaterBuilder,
    mut manifest: Value,
    current_code: u32,
) -> Result<Option<Release>, String> {
    let code = manifest_code(&manifest)?;
    let version = manifest["version"]
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or("更新清单缺少版本号。")?;
    let version = version.strip_prefix('v').unwrap_or(version).to_owned();
    manifest["version"] = Value::String(signed_version(&version, code));
    let Some(update) = builder
        // 只按构建号判断，允许为相同的展示版本发布修复包。
        .version_comparator(move |_, _| code > current_code)
        .build()
        .map_err(check_error)?
        .restore_update(manifest)
        .map_err(check_error)?
    else {
        return Ok(None);
    };
    if update.download_url.scheme() != "https" || update.signature.trim().is_empty() {
        return Err("更新信息中缺少安全的下载地址或签名。".into());
    }
    Ok(Some(Release {
        code,
        version,
        update,
    }))
}

#[derive(Default)]
pub struct Updates {
    // 保留插件已检查的更新。前端只能确认版本，不能指定下载地址或签名。
    pending: Mutex<Option<Release>>,
    installed: std::sync::atomic::AtomicBool,
}

impl Updates {
    fn acquire(&self, window: &WebviewWindow) -> Result<MutexGuard<'_, Option<Release>>, String> {
        if window.label() != "main" {
            return Err("请从主窗口检查更新。".into());
        }
        self.pending
            .try_lock()
            .map_err(|_| "正在更新，请稍后再试。".into())
    }
}

fn check_error(error: Error) -> String {
    match error {
        Error::TargetNotFound(_) | Error::TargetsNotFound(_) => "暂未发布适用于当前系统的更新包。",
        Error::Serialization(_) | Error::Semver(_) | Error::UrlParse(_) => {
            "更新信息格式不正确，请稍后再试。"
        }
        Error::Reqwest(ref e) if e.is_decode() => "更新信息格式不正确，请稍后再试。",
        Error::Reqwest(ref e) if e.is_timeout() => "连接更新服务超时，请稍后重试。",
        Error::ReleaseNotFound => "暂时无法获取版本信息，请稍后再试。",
        _ => "无法连接更新服务，请检查网络后重试。",
    }
    .into()
}

fn download_error(error: Error) -> String {
    match error {
        Error::Minisign(_)
        | Error::Base64(_)
        | Error::SignatureUtf8(_)
        | Error::MissingSignedVersion
        | Error::SignedVersionMismatch { .. } => "更新包签名或版本校验失败，已停止安装。",
        _ => "下载更新失败，请检查网络后重试。",
    }
    .into()
}

#[tauri::command]
pub async fn check_update(
    window: WebviewWindow,
    state: tauri::State<'_, Updates>,
) -> Result<Value, String> {
    let mut pending = state.acquire(&window)?;
    *pending = None;
    let config = &window.config().plugins.0["updater"];
    let endpoint = config["endpoints"][0].as_str().ok_or("未配置更新地址。")?;
    let manifest = fetch_manifest(endpoint).await?;
    if manifest["distribution"] == "manual" {
        return manual_update_info(config, &manifest, CODE, &manual_target());
    }
    let Some(release) = resolve_release(window.updater_builder(), manifest, CODE)? else {
        return Ok(json!({ "currentVersion": DISPLAY_VERSION, "currentCode": CODE }));
    };
    let message = if cfg!(debug_assertions) {
        "开发版仅支持检查更新，请使用正式版安装更新。"
    } else if config["pubkey"]
        .as_str()
        .is_none_or(|key| key.trim().is_empty())
    {
        "当前客户端未配置更新公钥，无法安装更新。"
    } else {
        ""
    };
    let info = json!({
        "currentVersion": DISPLAY_VERSION,
        "currentCode": CODE,
        "version": release.version,
        "code": release.code,
        "notes": release.update.body.as_deref().unwrap_or_default(),
        "canInstall": message.is_empty(),
        "message": message
    });
    if message.is_empty() {
        *pending = Some(release);
    }
    Ok(info)
}

#[tauri::command]
pub async fn install_update(
    window: WebviewWindow,
    state: tauri::State<'_, Updates>,
    version: String,
    code: u32,
    progress: Channel<Value>,
) -> Result<(), String> {
    let mut pending = state.acquire(&window)?;
    let mut update = pending
        .take()
        .filter(|item| item.code == code && item.version == version)
        .ok_or("更新信息已失效，请重新检查。")?
        .update;
    update.timeout = Some(Duration::from_secs(300));
    let mut received = 0u64;
    let mut last = Instant::now();
    let bytes = update
        .download(
            |len, total| {
                received += len as u64;
                if last.elapsed() >= Duration::from_millis(100) || total == Some(received) {
                    let _ = progress.send(json!({ "received": received, "total": total }));
                    last = Instant::now();
                }
            },
            || {},
        )
        .await
        .map_err(download_error)?;
    // download 已校验包签名及其绑定的版本。Windows 安装器会在启动时退出应用。
    let _ = progress.send(json!({ "installing": true }));
    tokio::task::spawn_blocking(move || update.install(bytes))
        .await
        .map_err(|_| "无法启动安装程序。")?
        .map_err(|_| "安装更新失败，请检查磁盘空间和安装目录权限。")?;
    state
        .installed
        .store(true, std::sync::atomic::Ordering::Release);
    Ok(())
}

#[tauri::command]
pub fn restart_updated_app(
    window: WebviewWindow,
    state: tauri::State<'_, Updates>,
) -> Result<(), String> {
    if window.label() != "main" || !state.installed.load(std::sync::atomic::Ordering::Acquire) {
        return Err("更新尚未安装。".into());
    }
    window.app_handle().request_restart();
    Ok(())
}
