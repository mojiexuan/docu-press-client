import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import assert from 'node:assert/strict';

const target = process.argv[2];
assert.match(target, /^(aarch64|x86_64)-(pc-windows-msvc|apple-darwin|unknown-linux-gnu)$/);
const arm = target.startsWith('aarch64');
const release = join('src-tauri', 'target', target, 'release');
const binary = join(release, 'docu-press-client');
const files = [];

function bundle(format, suffix) {
  const dir = join(release, 'bundle', format);
  const names = readdirSync(dir).filter(name => name.endsWith(suffix));
  assert.equal(names.length, 1, `Expected one ${suffix} in ${dir}, found ${names.length}`);
  const path = join(dir, names[0]);
  files.push({ path, name: names[0] });
  return path;
}

if (target.endsWith('-msvc')) {
  // NSIS 的启动器与实际安装的应用架构可能不同，检查应用自身的 PE 头。
  const app = readFileSync(binary + '.exe');
  const pe = app.readUInt32LE(0x3c);
  assert.equal(app.readUInt32LE(pe), 0x4550);
  assert.equal(app.readUInt16LE(pe + 4), arm ? 0xaa64 : 0x8664);
  const installer = readFileSync(bundle('nsis', '-setup.exe'));
  assert.equal(installer.toString('ascii', 0, 2), 'MZ');
  assert.ok(installer.includes('NullsoftInst'), 'Missing NSIS header');
  assert.ok(installer.includes('DocuPress.Setup.NSIS'), 'Missing custom DocuPress setup UI');
} else if (target.endsWith('-darwin')) {
  execFileSync('lipo', [binary, '-verify_arch', arm ? 'arm64' : 'x86_64']);
  execFileSync('hdiutil', ['verify', bundle('dmg', '.dmg')], { stdio: 'inherit' });
} else {
  const deb = bundle('deb', '.deb');
  assert.equal(execFileSync('dpkg-deb', ['-f', deb, 'Architecture'], { encoding: 'utf8' }).trim(),
    arm ? 'arm64' : 'amd64');
  for (const path of [binary, bundle('appimage', '.AppImage')]) {
    const elf = readFileSync(path);
    assert.equal(elf.readUInt32BE(0), 0x7f454c46);
    assert.equal(elf.readUInt16LE(18), arm ? 183 : 62);
  }
}

mkdirSync('packages', { recursive: true });
const checksums = files.map(({ path, name }) => {
  const dest = join('packages', name);
  copyFileSync(path, dest);
  const hash = createHash('sha256').update(readFileSync(dest)).digest('hex');
  return `${hash}  ${name}\n`;
}).join('');
writeFileSync('packages/SHA256SUMS', checksums);
console.log(`Verified ${target}\n${checksums}`);
