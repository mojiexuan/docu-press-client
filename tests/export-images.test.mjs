import assert from 'node:assert/strict';
import { win32 } from 'node:path';
import test from 'node:test';
import { createMarkdown } from 'markdown-it-docu-press';
import { createExporter } from 'markdown-it-docu-press/export';
import { createImageResolver } from '../src/app/exportImages.ts';

const filePath = 'D:\\笔记\\未命名.md';

function mockFiles(t, read) {
  globalThis.window = {
    __TAURI_INTERNALS__: {
      async invoke(command, args) {
        if (command === 'plugin:path|dirname') return win32.dirname(args.path);
        if (command === 'plugin:path|resolve') return win32.resolve(...args.paths);
        assert.equal(command, 'plugin:fs|read_file');
        return read(args.path);
      },
    },
  };
  t.after(() => { delete globalThis.window; });
}

test('导出器按草稿图片基准解析资源，解码一次并将重复引用内嵌到离线 HTML', async t => {
  const paths = [];
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR+YAAAAASUVORK5CYII=';
  mockFiles(t, path => {
    paths.push(path);
    return Uint8Array.from(atob(png), c => c.charCodeAt(0));
  });
  const doc = createExporter({
    engine: createMarkdown(), resolveImage: createImageResolver(filePath),
  }).parse('![图][ref] ![同一张图][ref]\n\n[ref]: ./assets/示例%20%281%29%23%2520.PNG?v=1#img');
  const html = await doc.toHTML();
  assert.deepEqual(paths, ['D:\\笔记\\assets\\示例 (1)#%20.PNG']);
  assert.equal(html.split('data:image/png;base64,' + png).length, 3);
  assert.doesNotMatch(html, /assets\/|blob:/);
});

test('沿用本地预览的文件范围，拒绝绝对路径、未知协议和未授权图片', async t => {
  const paths = [];
  mockFiles(t, path => {
    paths.push(path);
    if (path === 'D:\\outside.png') throw new Error('未授权');
    return [1, 2, 3];
  });
  const resolve = createImageResolver(filePath);
  for (const src of [
    'C%3A%5Cprivate.png', '//host/a.png', '%2Froot/img.png', 'file:///a.jpg', 'blob:a.png',
    'assets/a%00.jpg', 'assets/a.png:stream.jpg', 'assets/not-an-image.txt', 'png',
  ]) await assert.rejects(resolve(src), /无效的图片路径/);
  await assert.rejects(createImageResolver('')('assets/a.png'), /请先保存笔记/);
  assert.deepEqual(paths, []);
  await assert.rejects(resolve('../outside.png'), /未授权/);
  const result = await resolve('assets/photo.JPEG');
  assert.equal(result.mime, 'image/jpeg');
  assert.deepEqual([...result.data], [1, 2, 3]);
  assert.deepEqual(paths, ['D:\\outside.png', 'D:\\笔记\\assets\\photo.JPEG']);
});

test('允许跨域的网络图片转为 PNG，禁止跨域的图片不改用本地访问', async t => {
  const requests = [];
  globalThis.Image = class {
    naturalWidth = 24;
    naturalHeight = 18;
    async decode() {
      requests.push([this.src, this.crossOrigin, this.referrerPolicy]);
      if (this.src.endsWith('denied.jpg')) throw new Error('CORS');
    }
  };
  globalThis.document = {
    createElement() {
      return {
        getContext: () => ({ drawImage() {} }),
        toBlob(callback, type) {
          assert.equal(type, 'image/png');
          assert.deepEqual([this.width, this.height], [24, 18]);
          callback(new Blob(['abc']));
        },
      };
    },
  };
  t.after(() => { delete globalThis.Image; delete globalThis.document; });
  const resolve = createImageResolver('');
  const src = 'https://example.org/logo.svg';
  const result = await resolve(src);
  assert.deepEqual(requests, [[src, 'anonymous', 'no-referrer']]);
  assert.equal(result.mime, 'image/png');
  assert.equal(new TextDecoder().decode(result.data), 'abc');
  await assert.rejects(resolve('https://example.org/denied.jpg'), /跨域/);
  await assert.rejects(resolve('https://user:pass@example.org/a.jpg'), /登录信息/);
  assert.equal(requests.length, 2);
});
