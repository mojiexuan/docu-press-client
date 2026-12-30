import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate as flush } from 'node:timers/promises';
import { history, undo } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { ViewPlugin } from '@codemirror/view';
import { imageInput } from '../src/app/components/edit/image-input.ts';

const png = new File(['data'], 'image.png', { type: 'image/png' });

function setup(t, doc = 'ABC', readOnly = false) {
  const batches = [];
  const errors = [];
  const save = files => new Promise((resolve, reject) => batches.push({ files, resolve, reject }));
  // 用真正的 CM 事务驱动插件，只模拟视图和系统拖放事件。
  const spy = t.mock.method(ViewPlugin, 'define');
  imageInput(save, error => errors.push(error));
  const [create, { eventHandlers }] = spy.mock.calls.at(-1).arguments;
  spy.mock.restore();
  let state = EditorState.create({
    doc, selection: { anchor: 1, head: 2 }, extensions: [history(), EditorState.readOnly.of(readOnly)],
  });
  const view = {
    get state() { return state; },
    dom: new EventTarget(),
    posAtCoords: ({ x }) => x,
    focus() {},
    dispatch(spec) {
      const tr = spec.state ? spec : state.update(spec);
      state = tr.state;
      plugin.update({ changes: tr.changes });
    },
  };
  const plugin = create(view);
  const paste = data => eventHandlers.paste.call(plugin, { clipboardData: data });
  const drop = data => eventHandlers.drop.call(plugin, { dataTransfer: data, clientX: 3, clientY: 0 });
  return { view, batches, errors, paste, drop, destroy: plugin.destroy };
}

test('粘贴截图和多图替换选择，转义图片名称及相对路径，整批撤销', async t => {
  const { paste, batches, view } = setup(t);
  const jpg = new File(['data'], '图[1]*.JPG');
  assert.ok(paste({ files: [png, jpg], items: [{ kind: 'file', getAsFile: () => png }] }));
  assert.deepEqual(batches[0].files, [png, jpg]);
  batches[0].resolve(['assets/0.png', 'assets\\a (1)#.jpg']);
  await flush();
  const result = '![图片](assets/0.png)\n![图\\[1\\]\\*](assets/a%20%281%29%23.jpg)';
  assert.equal(view.state.sliceDoc(), 'A' + result + 'C');
  assert.equal(view.state.selection.main.head, 1 + result.length);
  assert.ok(undo(view));
  assert.equal(view.state.sliceDoc(), 'ABC');
});

test('拖图按落点插入，剪贴板文件项可通过 MIME 识别，普通文本不拦截', async t => {
  const { paste, drop, batches, errors, view } = setup(t);
  const text = { types: ['text/plain'], items: [{ kind: 'string' }] };
  assert.equal(paste(text), false);
  assert.equal(drop(text), false);
  const files = ['image/svg+xml', 'image/x-ms-bmp', 'image/webp'].map(type => new File(['x'], '', { type }));
  assert.ok(drop({ items: files.map(file => ({ kind: 'file', getAsFile: () => file })) }));
  assert.deepEqual(batches[0].files, files);
  batches[0].resolve(['a.png', 'b.png', 'c.webp']);
  await flush();
  assert.equal(view.state.sliceDoc(), 'ABC![图片](a.png)\n![图片](b.png)\n![图片](c.webp)');
  assert.ok(drop({ files: [new File(['x'], 'bad.tiff', { type: 'image/tiff' })] }));
  assert.equal(errors.length, 1);
  assert.equal(batches.length, 1);
});

test('等待期间选区跟随修改，保留后来输入的内容，按粘贴顺序逐批插入', async t => {
  const { paste, view, batches } = setup(t);
  paste({ files: [png] });
  paste({ files: [png] });
  assert.equal(batches.length, 1);
  view.dispatch({ changes: { from: 0, insert: '前' } });
  view.dispatch({ changes: { from: 2, to: 3, insert: '新' } });
  batches[0].resolve(['1.png']);
  await flush();
  assert.equal(batches.length, 2);
  batches[1].resolve(['2.png']);
  await flush();
  assert.equal(view.state.sliceDoc(), '前A新![图片](1.png)![图片](2.png)C');
});

test('失败后继续队列，切换文档销毁插件时取消余下插入', async t => {
  const { paste, view, batches, destroy, errors } = setup(t);
  for (let i = 0; i < 3; i++) paste({ files: [png] });
  batches[0].reject(new Error('无法保存图片'));
  await flush();
  assert.deepEqual(errors, ['无法保存图片']);
  destroy();
  batches[1].resolve(['2.png']);
  await flush();
  assert.equal(batches.length, 2);
  assert.equal(view.state.sliceDoc(), 'ABC');
});

test('只读编辑器拦截图片文件，不启动保存', t => {
  const { paste, drop, batches } = setup(t, 'ABC', true);
  assert.ok(paste({ files: [png] }));
  assert.ok(drop({ files: [png] }));
  assert.equal(batches.length, 0);
});
