import assert from 'node:assert/strict';
import { win32 } from 'node:path';
import { setImmediate as flush } from 'node:timers/promises';
import test from 'node:test';
import { createImageCache } from '../src/app/components/edit/preview.ts';

const path = 'D:\\docs\\note.md';

function image(src) {
  return {
    dataset: { localImage: src }, isConnected: true, writes: 0,
    get src() { return this.url; },
    set src(url) { this.writes++; this.url = url; },
    getAttribute(name) { return this[name] ?? null; },
    removeAttribute(name) { delete this[name === 'src' ? 'url' : name]; },
  };
}

function setup(t) {
  const requests = [];
  const revoked = [];
  let serial = 0;
  t.mock.method(URL, 'createObjectURL', () => 'blob:' + ++serial);
  t.mock.method(URL, 'revokeObjectURL', url => { revoked.push(url); });
  globalThis.window = {
    __TAURI_INTERNALS__: {
      async invoke(command, args) {
        if (command === 'plugin:path|dirname') return win32.dirname(args.path);
        if (command === 'plugin:path|resolve') return win32.resolve(...args.paths);
        assert.equal(command, 'plugin:fs|read_file');
        return new Promise((resolve, reject) => requests.push({
          path: args.path, done: () => resolve([1, 2, 3]), fail: () => reject(new Error('未授权')),
        }));
      },
    },
  };
  const cache = createImageCache();
  t.after(() => { cache.destroy(); delete globalThis.window; });
  function show(images, file = path, scope) {
    cache.refresh({ querySelectorAll: () => images }, file, scope);
    return flush();
  }
  return { show, requests, revoked, cache };
}

test('同图共享一次读取，刷新不重设 src，最后一个节点退出时才回收', async t => {
  const { show, requests, revoked } = setup(t);
  const first = image('assets/a%20b.png');
  const second = image('assets/a%20b.png');
  await show([first, second]);
  assert.equal(requests[0].path, 'D:\\docs\\assets\\a b.png');
  requests[0].done();
  await show([first, second]);
  await show([first]);
  assert.equal(requests.length, 1);
  assert.equal(first.src, 'blob:1');
  assert.equal(first.writes, 1);
  assert.deepEqual(revoked, []);
  await show([]);
  assert.deepEqual(revoked, ['blob:1']);
});

test('切换图片后旧请求的成功或失败不覆盖新图片，销毁后回收迟到的 URL', async t => {
  const { show, requests, revoked, cache } = setup(t);
  const img = image('a.png');
  const other = image('a.png');
  await show([img, other]);
  img.dataset.localImage = 'b.jpg';
  await show([img, other]);
  img.dataset.localImage = 'c.jpg';
  await show([img, other]);
  requests[2].done();
  await flush();
  requests[0].fail();
  requests[1].done();
  await flush();
  assert.equal(img.src, 'blob:1');
  assert.equal(img.title, undefined);
  assert.ok(other.dataset.imageError);
  assert.deepEqual(revoked, ['blob:2']);
  const previousError = img.onerror;
  img.dataset.localImage = 'd.jpg';
  await show([img]);
  previousError();
  assert.equal(img.src, undefined);
  assert.equal(img.dataset.imageError, undefined);
  cache.destroy();
  requests[3].done();
  await flush();
  assert.equal(img.src, undefined);
  assert.deepEqual(revoked, ['blob:2', 'blob:1', 'blob:3']);
});

test('无路径、权限不足、解码失败时显示错误，授权改变后允许重试并保留图片标题', async t => {
  const { show, requests } = setup(t);
  const img = image('a.png');
  img.title = '图片说明';
  await show([img], '');
  assert.match(img.title, /保存文档/);
  await show([img]);
  requests[0].fail();
  await show([img]);
  await show([img]);
  assert.match(img.title, /未授权/);
  assert.equal(requests.length, 1);
  await show([img], path, 'D:\\docs');
  requests[1].done();
  await flush();
  assert.equal(img.src, 'blob:1');
  assert.equal(img.title, '图片说明');
  assert.equal(img.dataset.imageError, undefined);
  img.onerror();
  await show([img], path, 'D:\\docs');
  assert.match(img.title, /解码/);
  assert.equal(img.src, undefined);
  assert.equal(requests.length, 2);
  await show([img], 'D:\\other\\note.md');
  requests[2].done();
  await flush();
  assert.equal(img.src, 'blob:2');
  assert.equal(img.title, '图片说明');
});
