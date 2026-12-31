import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { endpoint, prepareRelease, publishRelease } from '../scripts/desktop-release.mjs';
import { desktopCode, desktopVersion } from '../scripts/release-version.mjs';

const pkg = { code: 101, version: '1.0.1' };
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
      const name = `DocuPress_${pkg.version}_${suffix}`;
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
  assert.equal(desktopCode(1), 100);
  assert.equal(desktopCode(3), 102);
  assert.equal(desktopCode(4), 103);
  assert.equal(desktopVersion(desktopCode(4)), '1.0.3');
  assert.equal(desktopVersion(109), '1.0.9');
  assert.equal(desktopVersion(110), '1.1.0');
  assert.equal(desktopVersion(200), '2.0.0');
  assert.equal(desktopVersion(1001), '10.0.1');
  assert.throws(() => prepareRelease('.', { version: '1.0.0', code: 103 }, commit), /code/);
  for (const invalid of [0, '1', -1, NaN, 1.5, 0xffffffff]) {
    assert.throws(() => desktopCode(invalid));
  }
});

test('CI 的版本同步可重复执行，只更新 Cargo 锁文件中的客户端版本', t => {
  const root = mkdtempSync(join(tmpdir(), 'docupress-version-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ['scripts', 'src-tauri']) mkdirSync(join(root, dir));
  for (const path of ['package.json', 'scripts/ci-version.mjs', 'scripts/release-version.mjs',
    'src-tauri/Cargo.toml', 'src-tauri/Cargo.lock']) {
    copyFileSync(new URL('../' + path, import.meta.url), join(root, path));
  }
  const read = path => readFileSync(join(root, path), 'utf8');
  const lock = read('src-tauri/Cargo.lock');
  for (const run of [4, 4, 5, 11]) {
    execFileSync(process.execPath, ['scripts/ci-version.mjs'], {
      cwd: root, env: { ...process.env, GITHUB_ACTIONS: 'true', GITHUB_RUN_NUMBER: String(run) },
    });
    const result = JSON.parse(read('package.json'));
    const version = desktopVersion(run + 99);
    assert.equal(result.code, run + 99);
    assert.equal(result.version, version);
    const crate = /name = "docu-press-client"\r?\nversion = "[^"]+"/;
    for (const file of ['Cargo.toml', 'Cargo.lock']) {
      assert.ok(read('src-tauri/' + file).match(crate)[0].endsWith(`version = "${version}"`));
    }
    assert.equal(read('src-tauri/Cargo.lock').replace(crate, ''), lock.replace(crate, ''));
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
  const path = join(dir('macOS-Intel'), `DocuPress_${pkg.version}_x64.dmg`);
  writeFileSync(path, 'damaged');
  assert.throws(prepare, /SHA256/);
  rmSync(path);
  assert.throws(prepare);
  writeFileSync(path, `DocuPress_${pkg.version}_x64.dmg`);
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
