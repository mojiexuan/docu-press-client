import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import pkg from '../package.json' with { type: 'json' };
import { endpoint } from './desktop-release.mjs';
import { desktopVersion } from './release-version.mjs';

const start = '<!-- docupress-downloads:start -->';
const end = '<!-- docupress-downloads:end -->';

function downloadTable(manifest, expected) {
  const { distribution, version, code, commit, downloads, checksums } = manifest;
  if (distribution !== 'manual' || !Number.isInteger(code) || code < 1 || code > 0xffff_ffff ||
      typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version) ||
      typeof commit !== 'string' || !/^[0-9a-f]{40}$/.test(commit) ||
      Object.keys(downloads ?? {}).length !== 8) {
    throw new Error('下载清单不完整，保留原有下载列表');
  }
  if (expected && (version !== expected.version || code !== expected.code || commit !== expected.commit)) {
    throw new Error('线上清单与本次发布不一致，保留原有下载列表');
  }
  if (code >= 103 && version !== desktopVersion(code)) {
    throw new Error('线上版本名和构建号不一致，保留原有下载列表');
  }
  const base = new URL(`/${code}/`, endpoint).href;
  if (endpoint.protocol !== 'https:' || checksums !== base + 'SHA256SUMS') {
    throw new Error('校验文件链接无效');
  }
  function link(platform, suffix, label) {
    const file = downloads[platform];
    const url = base + 'docupress-' + suffix;
    if (file?.url !== url || !Number.isSafeInteger(file.size) || file.size <= 0 ||
        typeof file.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(file.sha256)) {
      throw new Error(`${platform} 下载信息无效`);
    }
    return `[${label}](${url})`;
  }
  function linux(arch, name) {
    const app = link(`linux-${arch}`, `linux-${name}.AppImage`, 'AppImage');
    const deb = link(`linux-${arch}-deb`, `linux-${name}.deb`, 'DEB');
    return `${deb} · ${app}`;
  }
  const win64 = link('windows-x86_64', 'win-x64.exe', 'Intel / AMD · EXE');
  const winArm = link('windows-aarch64', 'win-arm64.exe', 'ARM64 · EXE');
  const mac64 = link('darwin-x86_64', 'mac-x64.dmg', 'Intel · DMG');
  const macArm = link('darwin-aarch64', 'mac-arm64.dmg', 'Apple M 系列 · DMG');
  return [
    `## 下载 DocuPress ${version}`,
    '',
    '| 系统 | x64 | ARM64 |',
    '| --- | --- | --- |',
    `| **Windows** | ${win64} | ${winArm} |`,
    `| **macOS** | ${mac64} | ${macArm} |`,
    `| **Linux** | ${linux('x86_64', 'x64')} | ${linux('aarch64', 'arm64')} |`,
    '',
    `当前安装包未签名，打开时系统可能提示安全警告。[查看文件校验值](${checksums})`,
  ].join('\n');
}

// 只替换两条唯一标记之间的内容，保留其余文案和仓库原本的换行方式。
export function updateReadme(source, manifest, expected) {
  const first = source.indexOf(start);
  const last = source.indexOf(end);
  if (first < 0 || last < first || first !== source.lastIndexOf(start) || last !== source.lastIndexOf(end)) {
    throw new Error('README 下载区域标记缺失、重复或顺序错误');
  }
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const table = downloadTable(manifest, expected).replaceAll('\n', newline);
  return source.slice(0, first + start.length) + newline + table + newline + source.slice(last);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { values } = parseArgs({ options: { release: { type: 'boolean' } } });
  const expected = values.release
    ? { version: pkg.version, code: pkg.code, commit: process.env.GITHUB_SHA } : undefined;
  const response = await fetch(endpoint, { redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`读取下载清单失败 (HTTP ${response.status})`);
  const manifest = await response.json();
  const path = new URL('../README.md', import.meta.url);
  const source = readFileSync(path, 'utf8');
  const output = updateReadme(source, manifest, expected);
  if (source !== output) writeFileSync(path, output);
  console.log(`README 下载列表已同步至 DocuPress ${manifest.version} (${manifest.code})`);
}
