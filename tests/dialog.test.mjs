import assert from 'node:assert/strict';
import test from 'node:test';
import { activeDialog, cancelDialogs, finishDialog, showDialog, showError } from '../src/dialog.ts';

test('异步报错排在当前询问之后，不会替用户确认移到回收站', async () => {
  const trash = showDialog({ kind: 'trash', title: '移到回收站？', message: '笔记.md', action: '移到回收站' });
  const failure = showError('导出失败', new Error('图片无法读取'));
  assert.equal(activeDialog.value.kind, 'trash');
  finishDialog(false);
  assert.equal(await trash, false);
  assert.equal(activeDialog.value.title, '导出失败');
  assert.equal(activeDialog.value.message, '图片无法读取');
  assert.equal(activeDialog.value.action, undefined);
  finishDialog(true);
  assert.equal(await failure, true);
  assert.equal(activeDialog.value, undefined);
});

test('窗口卸载时安全取消所有等待中的操作，后续对话框仍可响应', async () => {
  const link = { kind: 'link', title: '打开链接？', message: 'https://example.org', action: '打开' };
  const tasks = [showDialog(link), showDialog(link), showDialog(link)];
  finishDialog(true);
  cancelDialogs();
  assert.deepEqual(await Promise.all(tasks), [true, false, false]);
  assert.equal(activeDialog.value, undefined);
  const next = showDialog(link);
  finishDialog(false);
  assert.equal(await next, false);
});
