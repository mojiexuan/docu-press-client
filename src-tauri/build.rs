fn main() {
    println!("cargo:rerun-if-changed=../package.json");
    let package: serde_json::Value =
        serde_json::from_str(include_str!("../package.json")).expect("无法读取 package.json");
    let code: std::num::NonZeroU32 = serde_json::from_value(package["code"].clone())
        .expect("package.json 的 code 必须为正整数 u32");
    println!("cargo:rustc-env=DOCUPRESS_VERSION_CODE={code}");
    let version = package["version"].as_str().expect("缺少 package.json 版本");
    println!("cargo:rustc-env=DOCUPRESS_DISPLAY_VERSION={version}");
    tauri_build::build()
}
