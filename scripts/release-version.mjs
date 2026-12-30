function validCode(code) {
  if (!Number.isInteger(code) || code < 1 || code > 0xffff_ffff) {
    throw new Error('code 必须是 1 到 4294967295 之间的整数');
  }
  return code;
}

// 首次打包运行 #1 的 code 为 100。重试同次运行时保持不变。
export function desktopCode(base, runNumber) {
  return validCode(validCode(base) + validCode(runNumber) - 1);
}

// 与 src-tauri/src/updates.rs 一致。Tauri 会在签名中记录完整版本号。
export function signedVersion({ version, code }) {
  validCode(code);
  return version + (version.includes('+') ? '.' : '+') + code;
}
