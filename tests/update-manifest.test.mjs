import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import pkg from '../package.json' with { type: 'json' };
import config from '../src-tauri/tauri.conf.json' with { type: 'json' };
import { signedVersion } from '../scripts/release-version.mjs';

const script = fileURLToPath(new URL('../scripts/update-manifest.mjs', import.meta.url));

// 仅模拟 Tauri 生成的签名文件结构，测试不使用任何密钥。
function signature(version = signedVersion(pkg)) {
  return Buffer.from([
    'untrusted comment: signature from tauri secret key',
    Buffer.concat([Buffer.from('ED'), Buffer.alloc(72, 255)]).toString('base64'),
    'trusted comment: timestamp:1700000000\tfile:payload' + (version ? '\tversion:' + version : ''),
    Buffer.alloc(64).toString('base64'),
  ].join('\n')).toString('base64');
}

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'docupress-manifest-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const output = join(root, 'latest.json');
  function add(target, name, sig = signature()) {
    mkdirSync(join(root, target), { recursive: true });
    const path = join(root, target, name);
    writeFileSync(path, 'test');
    if (sig !== null) writeFileSync(path + '.sig', sig + '\n');
    return path;
  }
  function run(...args) {
    return spawnSync(process.execPath, [script, '--input', root, ...args], { encoding: 'utf8' });
  }
  return { root, output, add, run };
}

test('签名版本绑定数字构建号，支持已有的 SemVer 构建信息', () => {
  assert.equal(signedVersion({ version: '1.0.3', code: 103 }), '1.0.3+103');
  assert.equal(signedVersion({ version: '1.0.2-beta.1+test', code: 102 }), '1.0.2-beta.1+test.102');
  assert.throws(() => signedVersion({ version: '1.0.0', code: 103 }), /code/);
  for (const code of [undefined, null, '101', 0, -1, 1.5, 2 ** 32]) {
    assert.throws(() => signedVersion({ version: '1.0.0', code }), /code/);
  }
});

test('从 Tauri 地址和项目版本生成多平台清单，保留签名并编码下载路径', t => {
  const { root, output, add, run } = fixture(t);
  const notes = join(root, 'notes.md');
  writeFileSync(notes, '更新说明\n支持多平台\n');
  const packages = {
    'windows-x86_64': '测试 #1.exe',
    'windows-i686-msi': 'DocuPress.msi',
    'darwin-aarch64': 'DocuPress.app.tar.gz',
    'linux-x86_64': 'DocuPress.AppImage',
    'linux-aarch64-deb': 'DocuPress.deb',
  };
  for (const [target, name] of Object.entries(packages)) add(target, name);
  const result = run('--notes', notes);
  assert.equal(result.status, 0, result.stderr);
  const manifest = JSON.parse(readFileSync(output, 'utf8'));
  assert.equal(manifest.version, pkg.version);
  assert.equal(manifest.code, pkg.code);
  assert.equal(typeof manifest.code, 'number');
  assert.equal(manifest.notes, '更新说明\n支持多平台');
  assert.equal(new Date(manifest.pub_date).toISOString(), manifest.pub_date);
  const base = new URL('.', config.plugins.updater.endpoints[0]).href;
  assert.deepEqual(Object.keys(manifest.platforms).sort(), Object.keys(packages).sort());
  for (const [target, name] of Object.entries(packages)) {
    assert.deepEqual(manifest.platforms[target], {
      url: `${base}releases/${pkg.code}/${target}/${encodeURIComponent(name)}`,
      signature: signature(),
    });
  }
});

test('允许自定义下载子路径，拒绝不安全的地址且保留原清单', t => {
  const { output, add, run } = fixture(t);
  add('windows-x86_64-nsis', 'setup.exe');
  const result = run('--base-url', 'https://example.org/desktop/');
  assert.equal(result.status, 0, result.stderr);
  const original = readFileSync(output, 'utf8');
  assert.equal(JSON.parse(original).platforms['windows-x86_64-nsis'].url,
    `https://example.org/desktop/releases/${pkg.code}/windows-x86_64-nsis/setup.exe`);
  for (const url of ['http://example.org', 'https://user:pass@example.org', 'https://example.org/?token=123']) {
    assert.equal(run('--base-url', url).status, 1);
    assert.equal(readFileSync(output, 'utf8'), original);
  }
});

test('拒绝缺失、损坏、无版本、版本不符的签名，避免把密钥写入清单或错误信息', t => {
  const { root, output, add, run } = fixture(t);
  const secret = Buffer.from('untrusted comment: tauri encrypted secret key\nexample').toString('base64');
  for (const sig of [null, '', secret, signature(''), signature('0.0.0-invalid'),
    signature(pkg.version), signature(`${pkg.version}+${pkg.code + 1}`)]) {
    add('windows-x86_64', 'setup.exe', sig);
    const result = run();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /签名|\.sig/);
    assert.ok(!result.stderr.includes(secret));
    assert.ok(!existsSync(output));
  }
  add('windows-x86_64', 'setup.exe');
  const notes = join(root, 'notes.txt');
  writeFileSync(notes, secret);
  assert.match(run('--notes', notes).stderr, /更新说明/);
  assert.ok(!existsSync(output));
});

test('拒绝空目录、重复的包和错误的平台或安装器类型', t => {
  const { add, run, output } = fixture(t);
  assert.match(run().stderr, /子目录/);
  add('windows-x86_64', 'setup.exe');
  add('windows-x86_64', 'installer.msi');
  assert.match(run().stderr, /同名/);
  for (const [target, name] of [['mac-arm64', 'app.app.tar.gz'], ['linux-x86_64-deb', 'app.rpm']]) {
    const invalid = fixture(t);
    invalid.add(target, name);
    assert.equal(invalid.run().status, 1);
    assert.ok(!existsSync(invalid.output));
  }
  assert.ok(!existsSync(output));
});
