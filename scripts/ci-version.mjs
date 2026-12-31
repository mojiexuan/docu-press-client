import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import pkg from '../package.json' with { type: 'json' };
import { desktopCode, desktopVersion } from './release-version.mjs';

// 仅改 Actions 检出的临时副本，确保设置页、Rust 和 R2 使用同一个构建号。
if (process.env.GITHUB_ACTIONS !== 'true') throw new Error('只能在 GitHub Actions 内设置构建号');
pkg.code = desktopCode(Number(process.env.GITHUB_RUN_NUMBER));
pkg.version = desktopVersion(pkg.code);

// cargo --locked 需要本地 crate 与锁文件版本一致，保留所有第三方依赖的锁定结果。
const crate = /^(name = "docu-press-client"\r?\nversion = ")[^"]+"/m;
for (const name of ['Cargo.toml', 'Cargo.lock']) {
  const path = new URL('../src-tauri/' + name, import.meta.url);
  const source = readFileSync(path, 'utf8');
  if (!crate.test(source)) throw new Error(`${name} 中未找到 docu-press-client 版本`);
  writeFileSync(path, source.replace(crate, (_, prefix) => prefix + pkg.version + '"'));
}
writeFileSync(new URL('../package.json', import.meta.url), JSON.stringify(pkg, null, 2) + '\n');
console.log(`DocuPress ${pkg.version} (code ${pkg.code})`);
