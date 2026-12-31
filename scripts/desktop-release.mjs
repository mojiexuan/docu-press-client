import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import config from '../src-tauri/tauri.conf.json' with { type: 'json' };
import { desktopVersion } from './release-version.mjs';

export const endpoint = new URL(config.plugins.updater.endpoints[0]);
const groups = {
  // 更新平台键对应 Tauri 原始文件后缀与公开下载后缀。
  'Windows-x64': { 'windows-x86_64': ['x64-setup.exe', 'win-x64.exe'] },
  'Windows-ARM64': { 'windows-aarch64': ['arm64-setup.exe', 'win-arm64.exe'] },
  'macOS-Intel': { 'darwin-x86_64': ['x64.dmg', 'mac-x64.dmg'] },
  'macOS-Apple-Silicon': { 'darwin-aarch64': ['aarch64.dmg', 'mac-arm64.dmg'] },
  'Linux-x64': {
    'linux-x86_64': ['amd64.AppImage', 'linux-x64.AppImage'],
    'linux-x86_64-deb': ['amd64.deb', 'linux-x64.deb'],
  },
  'Linux-ARM64': {
    'linux-aarch64': ['aarch64.AppImage', 'linux-arm64.AppImage'],
    'linux-aarch64-deb': ['arm64.deb', 'linux-arm64.deb'],
  },
};

// 只允许本次构建指定的安装包，绝不递归上传整个工作区或构件目录。
export function prepareRelease(root, { version, code }, commit) {
  assert.match(commit, /^[0-9a-f]{40}$/);
  assert.equal(version, desktopVersion(code), '发布版本号与 code 不一致');
  assert.equal(endpoint.protocol, 'https:');
  assert.equal(endpoint.pathname, '/latest.json');
  assert.ok(!config.plugins.updater.pubkey, '已启用签名更新，请改用签名发布流程');
  const prefix = `${code}/`;
  const files = [];
  const downloads = {};
  for (const [group, targets] of Object.entries(groups)) {
    const dir = join(root, `DocuPress-${group}-unsigned`);
    const entries = readdirSync(dir, { withFileTypes: true });
    assert.ok(entries.every(e => e.isFile()), `${group} 构件必须全是普通文件`);
    const sums = readFileSync(join(dir, 'SHA256SUMS'), 'utf8').trimEnd().split(/\r?\n/);
    assert.equal(sums.length, Object.keys(targets).length, `${group} 校验清单不完整`);
    assert.equal(entries.length, sums.length + 1, `${group} 构件数量不符`);
    for (const [platform, [sourceSuffix, publicSuffix]] of Object.entries(targets)) {
      const source = `DocuPress_${version}_${sourceSuffix}`;
      const path = join(dir, source);
      const data = readFileSync(path);
      const sha256 = createHash('sha256').update(data).digest('hex');
      assert.ok(data.length && sums.includes(`${sha256}  ${source}`), `${source} SHA256 校验失败`);
      const name = 'docupress-' + publicSuffix;
      const url = new URL(prefix + name, endpoint).href;
      downloads[platform] = { url, sha256, size: data.length };
      files.push({ name, path, sha256, size: data.length });
    }
  }
  const sums = files.map(f => `${f.sha256}  ${f.name}\n`).join('');
  const path = join(root, 'SHA256SUMS');
  writeFileSync(path, sums);
  files.push({ name: 'SHA256SUMS', path, size: sums.length,
    sha256: createHash('sha256').update(sums).digest('hex') });
  const manifest = {
    distribution: 'manual', version, code, commit, platforms: {}, downloads,
    checksums: new URL(prefix + 'SHA256SUMS', endpoint).href, pub_date: new Date().toISOString(),
  };
  return { prefix, files, manifest };
}

// 先按构建号上传并逐一从用户实际访问的域名回读，最后只切换一个对象。
export async function publishRelease({ prefix, files, manifest }, store) {
  const { current, etag } = await store.readLatest();
  assert.ok(etag && Number.isInteger(current.code) && current.code > 0, '线上清单缺少有效 code 或 ETag');
  assert.deepEqual(current.platforms, {}, '禁止覆盖签名更新清单');
  assert.ok(current.distribution === 'manual' || !current.distribution && !current.downloads,
    '不支持的更新清单类型');
  assert.ok(current.code <= manifest.code, '拒绝回退构建号');
  const retry = current.code === manifest.code;
  if (retry) {
    assert.equal(current.commit, manifest.commit, '该构建号已用于其他提交');
    assert.deepEqual(current.downloads, manifest.downloads, '已发布的构建内容不同，不能覆盖');
  }
  for (const file of files) {
    const key = prefix + file.name;
    if (!retry) await store.upload(key, file);
    await store.verify(key, file);
  }
  if (!retry) await store.switchLatest(manifest, etag);
  await store.verifyLatest(retry ? current : manifest);
}
