import { writeFileSync } from 'node:fs';
import process from 'node:process';
import pkg from '../package.json' with { type: 'json' };
import { desktopCode } from './release-version.mjs';

// 仅改 Actions 检出的临时副本，确保设置页、Rust 和 R2 使用同一个构建号。
if (process.env.GITHUB_ACTIONS !== 'true') throw new Error('只能在 GitHub Actions 内设置构建号');
pkg.code = desktopCode(pkg.code, Number(process.env.GITHUB_RUN_NUMBER));
writeFileSync(new URL('../package.json', import.meta.url), JSON.stringify(pkg, null, 2) + '\n');
console.log(`DocuPress ${pkg.version} (code ${pkg.code})`);
