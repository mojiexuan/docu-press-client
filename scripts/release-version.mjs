function validCode(code) {
  if (!Number.isInteger(code) || code < 1 || code > 0xffff_ffff) {
    throw new Error('code 必须是 1 到 4294967295 之间的整数');
  }
  return code;
}

// 工作流第 1 次运行的构建号固定为 100，与当前检出版本无关。
const firstDesktopCode = 100;
export function desktopCode(runNumber) {
  return validCode(firstDesktopCode + validCode(runNumber) - 1);
}

// 个位为补丁号，十位为次版本号，其余各位为主版本号。
export function desktopVersion(code) {
  validCode(code);
  return `${Math.floor(code / 100)}.${Math.floor(code / 10) % 10}.${code % 10}`;
}

// 与 src-tauri/src/updates.rs 一致。Tauri 会在签名中记录完整版本号。
export function signedVersion({ version, code }) {
  if (desktopVersion(code) !== version.split(/[+-]/, 1)[0]) {
    throw new Error('版本号与 code 不一致');
  }
  return version + (version.includes('+') ? '.' : '+') + code;
}
