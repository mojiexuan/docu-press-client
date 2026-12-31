import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { updateReadme } from '../scripts/readme-downloads.mjs';

const start = '<!-- docupress-downloads:start -->';
const end = '<!-- docupress-downloads:end -->';
const source = `# DocuPress\n\n${start}\n上一次发布\n${end}\n\n保留介绍。\n`;
const release = { version: '1.0.3', code: 103, commit: 'a'.repeat(40) };

function manifest() {
  const base = 'https://docupress.chenjiabao.cn/103/';
  const files = {
    'windows-x86_64': 'win-x64.exe', 'windows-aarch64': 'win-arm64.exe',
    'darwin-x86_64': 'mac-x64.dmg', 'darwin-aarch64': 'mac-arm64.dmg',
    'linux-x86_64': 'linux-x64.AppImage', 'linux-aarch64': 'linux-arm64.AppImage',
    'linux-x86_64-deb': 'linux-x64.deb', 'linux-aarch64-deb': 'linux-arm64.deb',
  };
  const downloads = Object.fromEntries(Object.entries(files).map(([target, file]) => [
    target, { url: base + 'docupress-' + file, sha256: 'b'.repeat(64), size: 120 },
  ]));
  return { ...release, distribution: 'manual', downloads, checksums: base + 'SHA256SUMS' };
}

test('仅替换下载区域，八个安装包与校验文件各出现一次，重试不重复追加', () => {
  const data = manifest();
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  for (const original of [readme, source, source.replaceAll('\n', '\r\n')]) {
    const result = updateReadme(original, data, release);
    assert.ok(result.startsWith(original.split(start)[0] + start));
    assert.ok(result.endsWith(end + original.split(end)[1]));
    if (original.includes('\r\n')) assert.doesNotMatch(result, /(?<!\r)\n/);
    const table = result.split(start)[1].split(end)[0];
    assert.match(table, /下载 DocuPress 1\.0\.3/);
    const urls = [...table.matchAll(/\]\((https:\/\/[^)]+)\)/g)].map(m => m[1]);
    assert.deepEqual(urls.sort(), [...Object.values(data.downloads).map(d => d.url), data.checksums].sort());
    assert.equal(updateReadme(result, data, release), result);
  }
});

test('禁止用其他构建的清单更新本次发布', () => {
  for (const different of [{ code: 102 }, { version: '1.0.4' }, { commit: 'c'.repeat(40) }]) {
    assert.throws(() => updateReadme(source, { ...manifest(), ...different }, release), /不一致/);
  }
});

test('拒绝标记错误、恶意文本、缺失文件、错误平台、其他域名或异常路径', () => {
  for (const invalid of [start, end, end + start, start + source, source + end]) {
    assert.throws(() => updateReadme(invalid, manifest()), /标记/);
  }
  for (const change of [
    m => { m.version = '1.0.0'; },
    m => { m.version = '1.0.3\n[link](https://example.org)'; },
    m => { m.checksums = 'https://example.org/SHA256SUMS'; },
    m => { delete m.downloads['linux-aarch64-deb']; },
    m => { m.downloads.other = m.downloads['windows-x86_64']; },
    m => { m.downloads['darwin-x86_64'].sha256 = ''; },
    m => { m.downloads['darwin-aarch64'].size = 0; },
  ]) {
    const data = manifest();
    change(data);
    assert.throws(() => updateReadme(source, data));
  }
  const data = manifest();
  const file = data.downloads['windows-x86_64'];
  const url = file.url;
  for (const badURL of [url.replace('https:', 'http:'), url.replace('.cn', '.cn.example.org'),
    url.replace('103', '102'), url.replace('x64', 'arm64'), url + '?redirect=other']) {
    file.url = badURL;
    assert.throws(() => updateReadme(source, data), /下载信息无效/);
  }
});
