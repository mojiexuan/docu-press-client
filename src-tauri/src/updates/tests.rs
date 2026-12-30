use super::*;
use tauri::test::{MockRuntime, mock_builder, mock_context, noop_assets};

// 临时密钥为 b"DocuPress update test" 签署的 1.0.0+101 测试向量，私钥不保留。
const PUBLIC_KEY: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDYxRjg3RDQxMkJCQTBCNjAKUldSZ0M3b3JRWDM0WVFGa09UdkRDd01IRmp5UEI4YUphVW9lazRKcGsrbUJvemdGQTV3ZzEyWGsK";
const SIGNATURE: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVSZ0M3b3JRWDM0WVUvTWdoV3hGLzBZN0hpR0tzNCtGWWhKam9DMzVEZWJWdGVoRFNWTkxCSXFSY0tRQndXbG04NWFwTXRNMUtsYzlJZEExeHdjSktCT0RreDEzZEFWS3dNPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk4NjExNjczCWZpbGU6dXBkYXRlLXRlc3QudHh0CXZlcnNpb246MS4wLjArMTAxCmh3SHkwMmxRZ05IRnFIMmplNWlWeHZWOU9ZRmp5Tm9VT1lGVytwMEJTbjltcENWcXE4QmY5c1dUMzNUZHluMWpRaG9XYUUyZ050cVVlTWFDendSc0RBPT0K";

fn test_app() -> tauri::App<MockRuntime> {
    let mut context = mock_context(noop_assets());
    let config: Value = serde_json::from_str(include_str!("../../tauri.conf.json")).unwrap();
    context
        .config_mut()
        .plugins
        .0
        .insert("updater".into(), config["plugins"]["updater"].clone());
    context.package_info_mut().version = "1.0.0".parse().unwrap();
    mock_builder()
        .plugin(
            tauri_plugin_updater::Builder::new()
                .pubkey(PUBLIC_KEY)
                .build(),
        )
        .build(context)
        .unwrap()
}

fn manifest(version: &str, code: Value) -> Value {
    json!({"version":version,"code":code,"platforms":{
        "windows-x86_64":{"url":"https://example.org/DocuPress.exe","signature":SIGNATURE}
    }})
}

#[test]
fn only_numeric_code_decides_update_order() {
    let app = test_app();
    let resolve =
        |value| resolve_release(app.updater_builder().target("windows-x86_64"), value, 100);
    for code in [99, 100] {
        assert!(
            resolve(json!({"version":"9.9.9","code":code,"platforms":{}}))
                .unwrap()
                .is_none()
        );
    }
    for version in ["0.9.0", "1.0.0", "1.0.1"] {
        let release = resolve(manifest(version, json!(101))).unwrap().unwrap();
        assert_eq!(release.code, 101);
        assert_eq!(release.version, version);
    }
    assert_eq!(
        signed_version("1.0.0-beta.1+test", 102),
        "1.0.0-beta.1+test.102"
    );
    assert!(resolve(json!({"version":"9.0.0","platforms":{}})).is_err());
    for code in [
        json!(null),
        json!("101"),
        json!(1.5),
        json!(0),
        json!(-1),
        json!(4294967296u64),
    ] {
        assert!(resolve(manifest("2.0.0", code)).is_err());
    }
}

#[test]
fn package_signature_binds_code_and_version() {
    let app = test_app();
    let resolve = |version, code| {
        resolve_release(
            app.updater_builder().target("windows-x86_64"),
            manifest(version, code),
            100,
        )
        .unwrap()
        .unwrap()
        .update
    };
    let payload = b"DocuPress update test";
    let update = resolve("1.0.0", json!(101));
    update.verify(payload).unwrap();
    assert!(update.verify(b"modified").is_err());
    for other in [resolve("1.0.0", json!(102)), resolve("1.0.1", json!(101))] {
        assert!(matches!(
            other.verify(payload),
            Err(Error::SignedVersionMismatch { .. })
        ));
    }
}

fn manual_manifest(target: &str, file: &str) -> Value {
    let url = format!("https://example.org/101/docupress-{file}");
    json!({
        "distribution": "manual", "version": "1.0.0", "code": 101, "platforms": {}, "commit": "a".repeat(40),
        "downloads": {target: {"url": url, "size": 123, "sha256": "a".repeat(64)}}
    })
}

#[test]
fn manual_packages_only_offer_downloads_for_newer_builds() {
    let config = json!({"pubkey": "", "endpoints": ["https://example.org/latest.json"]});
    for (target, file) in [
        ("windows-x86_64", "win-x64.exe"),
        ("windows-aarch64", "win-arm64.exe"),
        ("darwin-x86_64", "mac-x64.dmg"),
        ("darwin-aarch64", "mac-arm64.dmg"),
        ("linux-x86_64", "linux-x64.AppImage"),
        ("linux-aarch64", "linux-arm64.AppImage"),
        ("linux-x86_64-deb", "linux-x64.deb"),
        ("linux-aarch64-deb", "linux-arm64.deb"),
    ] {
        let data = manual_manifest(target, file);
        let info = manual_update_info(&config, &data, 100, target).unwrap();
        assert_eq!(info["canInstall"], false);
        assert_eq!(info["code"], 101);
        assert_eq!(info["downloadUrl"], data["downloads"][target]["url"]);
        for current in [101, 102] {
            let info = manual_update_info(&config, &data, current, target).unwrap();
            assert!(info.get("downloadUrl").is_none());
        }
    }
}

#[test]
fn manual_download_must_match_origin_code_and_package() {
    let mut config = json!({"pubkey": "", "endpoints": ["https://example.org/latest.json"]});
    let target = "windows-x86_64";
    let mut data = manual_manifest(target, "win-x64.exe");
    let url = data["downloads"][target]["url"]
        .as_str()
        .unwrap()
        .to_string();
    for bad in [
        url.replace("https:", "http:"),
        url.replace("example.org", "example.org.bad.test"),
        url.replace("example.org", "example.org@bad.test"),
        url.replace("/101/", "/100/"),
        url.replace("/101/docupress-", "/docupress-101-"),
        url.replace("docupress", "../docupress"),
        url.replace("docupress", "releases/101/docupress"),
        url.replace("win-", "mac-"),
        url.replace("x64", "arm64"),
        url.replace(".exe", ".dmg"),
        format!("{url}?redirect=bad"),
    ] {
        data["downloads"][target]["url"] = json!(bad);
        assert!(manual_update_info(&config, &data, 100, target).is_err());
    }
    data["downloads"][target]["url"] = json!(url);
    let mut invalid_commit = data.clone();
    invalid_commit["commit"] = json!("g".repeat(40));
    assert!(manual_update_info(&config, &invalid_commit, 100, target).is_err());
    let mut invalid_sha = data.clone();
    invalid_sha["downloads"][target]["sha256"] = json!("a".repeat(63));
    assert!(manual_update_info(&config, &invalid_sha, 100, target).is_err());
    config["pubkey"] = json!(PUBLIC_KEY);
    assert!(manual_update_info(&config, &data, 100, target).is_err());
    let app = test_app();
    assert!(resolve_release(app.updater_builder().target(target), data, 100).is_err());
}

#[test]
#[ignore = "手动检查 R2 线上清单，需要联网"]
fn live_release_check() {
    let app = test_app();
    let endpoint = app.config().plugins.0["updater"]["endpoints"][0]
        .as_str()
        .unwrap();
    let data = tauri::async_runtime::block_on(fetch_manifest(endpoint)).unwrap();
    println!("endpoint {endpoint}, local {CODE}, remote {}", data["code"]);
    let expected = data["code"].as_u64().unwrap() > u64::from(CODE);
    if data["distribution"] == "manual" {
        let config = &app.config().plugins.0["updater"];
        let info = manual_update_info(config, &data, CODE, &manual_target()).unwrap();
        assert_eq!(info["downloadUrl"].is_string(), expected);
    } else {
        let release = resolve_release(app.updater_builder(), data, CODE).unwrap();
        assert_eq!(release.is_some(), expected);
    }
}
