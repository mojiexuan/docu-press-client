import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { endpoint, prepareRelease, publishRelease } from '../scripts/desktop-release.mjs';
import { desktopCode } from '../scripts/release-version.mjs';

const pkg = { code: 101, version: '1.0.0' };
const commit = 'a'.repeat(40);
const original = { version: '1.0.0', code: 100, platforms: {} };

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'docupress-r2-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const groups = {
    'Windows-x64': ['x64-setup.exe'],
    'Windows-ARM64': ['arm64-setup.exe'],
    'macOS-Intel': ['x64.dmg'],
    'macOS-Apple-Silicon': ['aarch64.dmg'],
    'Linux-x64': ['amd64.deb', 'amd64.AppImage'],
    'Linux-ARM64': ['arm64.deb', 'aarch64.AppImage'],
  };
  const dir = group => join(root, `DocuPress-${group}-unsigned`);
  for (const [group, suffixes] of Object.entries(groups)) {
    mkdirSync(dir(group));
    const hashes = suffixes.map(suffix => {
      const name = 'DocuPress_1.0.0_' + suffix;
      writeFileSync(join(dir(group), name), name);
      return createHash('sha256').update(name).digest('hex') + '  ' + name;
    });
    writeFileSync(join(dir(group), 'SHA256SUMS'), hashes.join('\n') + '\n');
  }
  return { dir, prepare: () => prepareRelease(root, pkg, commit) };
}

function bucket(current = original) {
  const events = [];
  return {
    events,
    readLatest: () => ({ current, etag: '"revision"' }),
    upload: key => events.push('put ' + key),
    verify: key => events.push('get ' + key),
    switchLatest(manifest, etag) {
      assert.equal(etag, '"revision"');
      assert.equal(manifest.code, 101);
      events.push('put latest.json');
    },
    verifyLatest: () => events.push('get latest.json'),
  };
}

test('六个平台共用递增的工作流构建号，重试保持相同 code', () => {
  assert.equal(desktopCode(100, 1), 100);
  assert.equal(desktopCode(100, 2), 101);
  assert.equal(desktopCode(100, 3), 102);
  for (const invalid of [0, '1', -1, NaN, 1.5, 0xffffffff]) {
    assert.throws(() => desktopCode(100, invalid));
  }
});

test('六组构件生成八个手动下载项，全部回读成功后才切换清单', async t => {
  const release = fixture(t).prepare();
  const { manifest, files } = release;
  assert.equal(manifest.distribution, 'manual');
  assert.deepEqual(manifest.platforms, {});
  assert.equal(Object.keys(manifest.downloads).length, 8);
  const expected = {
    'windows-x86_64': 'win-x64.exe', 'windows-aarch64': 'win-arm64.exe',
    'darwin-x86_64': 'mac-x64.dmg', 'darwin-aarch64': 'mac-arm64.dmg',
    'linux-x86_64': 'linux-x64.AppImage', 'linux-aarch64': 'linux-arm64.AppImage',
    'linux-x86_64-deb': 'linux-x64.deb', 'linux-aarch64-deb': 'linux-arm64.deb',
  };
  for (const [platform, suffix] of Object.entries(expected)) {
    assert.equal(manifest.downloads[platform].url, new URL('101/docupress-' + suffix, endpoint).href);
  }
  assert.equal(files.length, 9);
  assert.equal(manifest.checksums, new URL('101/SHA256SUMS', endpoint).href);
  assert.equal(files.at(-1).name, 'SHA256SUMS');
  assert.deepEqual(readFileSync(files.at(-1).path, 'utf8').trim().split('\n').sort(),
    Object.entries(expected).map(([platform, suffix]) =>
      manifest.downloads[platform].sha256 + '  docupress-' + suffix).sort());
  const r2 = bucket();
  await publishRelease(release, r2);
  assert.deepEqual(r2.events, [
    ...files.flatMap(f => ['put 101/' + f.name, 'get 101/' + f.name]),
    'put latest.json', 'get latest.json',
  ]);
});

test('缺包、包被篡改、混入多余文件时不生成可发布的清单', t => {
  const { dir, prepare } = fixture(t);
  const path = join(dir('macOS-Intel'), 'DocuPress_1.0.0_x64.dmg');
  writeFileSync(path, 'damaged');
  assert.throws(prepare, /SHA256/);
  rmSync(path);
  assert.throws(prepare);
  writeFileSync(path, 'DocuPress_1.0.0_x64.dmg');
  writeFileSync(join(dir('Linux-x64'), 'unrelated'), 'extra');
  assert.throws(prepare, /数量/);
});

test('上传、回读或条件写入失败时，不能发布不完整的版本', async t => {
  const release = fixture(t).prepare();
  for (const method of ['upload', 'verify', 'switchLatest']) {
    const r2 = bucket();
    r2[method] = () => { throw new Error('simulated failure'); };
    await assert.rejects(publishRelease(release, r2), /simulated failure/);
    assert.ok(r2.events.every(event => !event.endsWith('latest.json')));
  }
});

test('阻止版本倒退、同号异包或覆盖签名通道，成功后重试只校验', async t => {
  const release = fixture(t).prepare();
  for (const current of [
    { ...original, code: 102 },
    { ...original, code: '100' },
    { ...original, platforms: { 'windows-x86_64': { signature: 'existing' } } },
    { ...release.manifest, downloads: {} },
    { ...release.manifest, commit: 'b'.repeat(40) },
  ]) {
    const r2 = bucket(current);
    await assert.rejects(publishRelease(release, r2));
    assert.deepEqual(r2.events, []);
  }
  const r2 = bucket(release.manifest);
  await publishRelease(release, r2);
  assert.equal(r2.events.length, 10);
  assert.ok(r2.events.every(e => e.startsWith('get ')));
});
