// 与 src-tauri/src/updates.rs 一致。Tauri 会在签名中记录完整版本号。
export function signedVersion({ version, code }) {
  if (!Number.isInteger(code) || code < 1 || code > 0xffff_ffff) {
    throw new Error('package.json 的 code 必须是 1 到 4294967295 之间的整数');
  }
  return version + (version.includes('+') ? '.' : '+') + code;
}
