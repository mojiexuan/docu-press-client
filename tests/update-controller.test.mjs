import assert from 'node:assert/strict';
import test from 'node:test';
import { createUpdateController, initialUpdateState } from '../src/updateController.ts';

const current = { currentVersion: '1.0.0', currentCode: 100 };
const release = { ...current, version: '1.1.0', code: 101, notes: '优化编辑体验', canInstall: true };

function fixture(options = {}) {
  const state = initialUpdateState();
  const ctrl = createUpdateController(state, {
    check: async () => release,
    install: async () => {},
    restart: async () => {},
    blocked: () => '',
    skipped: () => 0,
    skip: () => {},
    ...options,
  });
  return { state, ctrl };
}

test('关闭启动检查时不发请求，仍可手动检查并跳过指定版本', async t => {
  const check = t.mock.fn(async () => release);
  const skip = t.mock.fn();
  const { state, ctrl } = fixture({ check, skip });
  await ctrl.startup(false);
  assert.equal(check.mock.callCount(), 0);
  await ctrl.action('check');
  assert.equal(state.phase, 'available');
  assert.equal(state.visible, true);
  assert.equal(state.notes, release.notes);
  await ctrl.action('skip');
  assert.deepEqual(skip.mock.calls[0].arguments, [release.code]);
  assert.equal(state.visible, false);
});

test('无更新、网络失败或已跳过时自动检查保持安静，手动检查显示相应结果', async () => {
  const offline = async () => { throw new Error('网络不可用'); };
  for (const [options, phase] of [
    [{ check: async () => current }, 'current'],
    [{ check: offline }, 'error'],
    [{ skipped: () => release.code }, 'available'],
  ]) {
    const { state, ctrl } = fixture(options);
    await ctrl.startup(true);
    assert.equal(state.visible, false);
    await ctrl.action('check');
    assert.equal(state.visible, true);
    assert.equal(state.phase, phase);
  }
  const { state, ctrl } = fixture({ skipped: () => release.code - 1 });
  await ctrl.startup(true);
  assert.equal(state.visible, true);
  assert.equal(state.version, release.version);
});

test('按整数构建号判新，版本名称相同或变小仍可收到更新', async t => {
  for (const [version, code, available] of [
    ['1.0.0', 101, true], ['0.9.0', 102, true], ['2.0.0', 100, false], ['2.0.0', 99, false],
  ]) {
    const install = t.mock.fn();
    const { state, ctrl } = fixture({ check: async () => ({ ...release, version, code }), install });
    await ctrl.action('check');
    assert.equal(state.currentCode, 100);
    assert.equal(state.phase, available ? 'available' : 'current');
    assert.equal(state.canInstall, available);
    await ctrl.action('install');
    assert.equal(install.mock.callCount(), available ? 1 : 0);
    if (available) assert.deepEqual(install.mock.calls[0].arguments.slice(0, 2), [version, code]);
  }
});

test('跳过仅针对指定构建号，同名新构建仍自动提示', async () => {
  let skipped = 0;
  const options = { skip: code => { skipped = code; }, skipped: () => skipped };
  const first = fixture(options);
  await first.ctrl.startup(true);
  await first.ctrl.action('skip');
  const renamed = fixture({ ...options, check: async () => ({ ...release, version: '2.0.0' }) });
  await renamed.ctrl.startup(true);
  assert.equal(renamed.state.visible, false);
  const next = fixture({ ...options, check: async () => ({ ...release, code: release.code + 1 }) });
  await next.ctrl.startup(true);
  assert.equal(next.state.visible, true);
  assert.equal(next.state.version, release.version);
});

test('构建号缺失、非正整数或超出 u32 范围时拒绝安装', async t => {
  const install = t.mock.fn();
  for (const code of [undefined, null, '101', -1, 0, 101.5, 2 ** 32]) {
    const { state, ctrl } = fixture({ check: async () => ({ ...release, code }), install });
    await ctrl.startup(true);
    assert.equal(state.visible, false);
    await ctrl.action('check');
    assert.equal(state.phase, 'error');
    assert.equal(state.visible, true);
    await ctrl.action('install');
  }
  assert.equal(install.mock.callCount(), 0);
});

test('手动检查复用启动时尚未完成的请求并显示结果', async t => {
  const pending = Promise.withResolvers();
  const check = t.mock.fn(() => pending.promise);
  const { state, ctrl } = fixture({ check });
  const startup = ctrl.startup(true);
  assert.equal(state.manualCheck, false);
  const manual = ctrl.action('check');
  assert.equal(state.manualCheck, true);
  assert.equal(state.phase, 'checking');
  pending.resolve(current);
  await Promise.all([startup, manual]);
  assert.equal(check.mock.callCount(), 1);
  assert.equal(state.phase, 'current');
  assert.equal(state.visible, true);
});

test('延迟的启动检查不会覆盖手动检查结果', async t => {
  const check = t.mock.fn(async () => current);
  const { state, ctrl } = fixture({ check });
  await ctrl.action('check');
  await ctrl.startup(true);
  assert.equal(check.mock.callCount(), 1);
  assert.equal(state.visible, true);
});

test('缺少公钥或存在未保存文档时拒绝安装', async t => {
  const install = t.mock.fn();
  const preview = fixture({ install, check: async () => ({ ...release, canInstall: false }) });
  await preview.ctrl.action('check');
  assert.equal(preview.state.canInstall, false);
  await preview.ctrl.action('install');
  const { state, ctrl } = fixture({ install, blocked: () => '请先保存文档' });
  await ctrl.action('check');
  await ctrl.action('install');
  assert.equal(install.mock.callCount(), 0);
  assert.equal(state.phase, 'blocked');
  assert.equal(state.message, '请先保存文档');
  assert.equal(state.visible, true);
});

test('无签名包仅在用户确认后打开已验证的下载地址，不调用安装器', async t => {
  const downloadUrl = 'https://example.org/releases/101/setup.exe';
  const openDownload = t.mock.fn();
  const install = t.mock.fn();
  const { state, ctrl } = fixture({
    check: async () => ({ ...release, downloadUrl, canInstall: false }),
    openDownload, install,
  });
  await ctrl.startup(true);
  assert.equal(state.visible, true);
  assert.equal(openDownload.mock.callCount(), 0);
  await ctrl.action('install');
  assert.equal(install.mock.callCount(), 0);
  await ctrl.action('download');
  assert.equal(state.visible, false);
  await ctrl.action('download');
  assert.equal(openDownload.mock.callCount(), 1);
  assert.deepEqual(openDownload.mock.calls[0].arguments, [downloadUrl]);
});

test('无法打开浏览器时允许重试，新检查不复用旧的下载地址', async () => {
  let info = { ...release, downloadUrl: 'https://example.org/setup.exe', canInstall: false };
  const { state, ctrl } = fixture({
    check: async () => info,
    openDownload: async () => { throw new Error(); },
  });
  await ctrl.action('check');
  await ctrl.action('download');
  assert.equal(state.visible, true);
  assert.equal(state.phase, 'error');
  assert.match(state.message, /浏览器/);
  info = release;
  await ctrl.action('check');
  assert.equal(state.downloadUrl, '');
  assert.equal(state.canInstall, true);
});

test('下载和安装时显示进度且无法关闭，安装成功后可重启', async t => {
  const started = Promise.withResolvers();
  const finished = Promise.withResolvers();
  const restart = t.mock.fn();
  const { state, ctrl } = fixture({
    install: async (version, code, progress) => {
      started.resolve({ version, code, progress });
      await finished.promise;
    },
    restart,
  });
  await ctrl.action('check');
  const installing = ctrl.action('install');
  const { version, code, progress } = await started.promise;
  assert.equal(version, release.version);
  assert.equal(code, release.code);
  progress({ received: 1, total: 3 });
  assert.equal(state.received, 1);
  assert.equal(state.total, 3);
  assert.equal(state.phase, 'downloading');
  await ctrl.action('dismiss');
  assert.equal(state.visible, true);
  progress({ installing: true });
  assert.equal(state.phase, 'installing');
  await ctrl.action('dismiss');
  await ctrl.action('skip');
  await ctrl.action('check');
  assert.equal(state.phase, 'installing');
  assert.equal(state.visible, true);
  finished.resolve();
  await installing;
  assert.equal(state.phase, 'installed');
  assert.equal(restart.mock.callCount(), 0);
  await ctrl.action('restart');
  assert.equal(restart.mock.callCount(), 1);
});

test('安装完成后若又有未保存的改动，重启前重新检查', async t => {
  let reason = '';
  const restart = t.mock.fn();
  const { state, ctrl } = fixture({ restart, blocked: () => reason });
  await ctrl.action('check');
  await ctrl.action('install');
  assert.equal(state.phase, 'installed');
  reason = '请先保存文档';
  await ctrl.action('restart');
  assert.equal(restart.mock.callCount(), 0);
  assert.equal(state.visible, true);
  assert.equal(state.message, reason);
  await ctrl.action('dismiss');
  reason = '';
  await ctrl.action('check');
  assert.equal(state.phase, 'installed');
  await ctrl.action('restart');
  assert.equal(restart.mock.callCount(), 1);
});

test('下载失败后可重新检查，清除上次失败信息和下载进度', async () => {
  const { state, ctrl } = fixture({
    install: async (_, _code, progress) => {
      progress({ received: 3, total: null });
      throw new Error('下载失败');
    },
  });
  await ctrl.action('check');
  await ctrl.action('install');
  assert.equal(state.phase, 'error');
  assert.equal(state.visible, true);
  assert.ok(state.message);
  await ctrl.action('check');
  assert.equal(state.phase, 'available');
  assert.equal(state.received, 0);
  assert.equal(state.message, '');
});
