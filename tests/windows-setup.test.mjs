import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { windowsBundle } from '../scripts/windows-setup.mjs';

test('Windows 安装向导使用打包目标的架构和目录，忽略传给 Cargo 的参数', () => {
  const intel = 'x86_64-pc-windows-msvc';
  const arm = 'aarch64-pc-windows-msvc';
  const args = ['build', '--ci', '--no-sign', '--target', arm, '--bundles', 'nsis', '--', '--locked'];
  assert.deepEqual(windowsBundle(args), {
    arch: 'arm64', dir: resolve('src-tauri/target', arm, 'release'),
  });
  assert.deepEqual(windowsBundle(['bundle', '--target=' + intel, '-b', 'msi,nsis', '-d']), {
    arch: 'x64', dir: resolve('src-tauri/target', intel, 'debug'),
  });
  assert.deepEqual(windowsBundle(['build', '-t', intel, '--', '--debug']), {
    arch: 'x64', dir: resolve('src-tauri/target', intel, 'release'),
  });
});

test('不封装开发服务、其他平台、仅 MSI 构建和未打包的应用', () => {
  for (const args of [
    ['dev'], ['build:update'], ['build', '--help'], ['build', '--no-bundle'],
    ['bundle', '--bundles=msi'], ['build', '-b', 'msi'],
    ['build', '--target', 'x86_64-unknown-linux-gnu'], ['build', '-t', 'aarch64-apple-darwin'],
  ]) assert.equal(windowsBundle(args), undefined);
});
