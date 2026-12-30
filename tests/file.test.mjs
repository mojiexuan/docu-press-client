import { answerDialogs } from './dialog-helper.mjs';
import { exportNote } from '../src/app/export.ts';
import assert from 'node:assert/strict';
import { win32 } from 'node:path';
import test from 'node:test';
import { createPinia } from 'pinia';
import useFileStore from '../src/app/stores/file.ts';
import { entry } from '../src/app/stores/tree.ts';

// 文件内容通过 Tauri 的二进制 IPC 传递，写入路径和选项则在请求头中。
function workspace() {
  const storage = new Map();
  const disk = new Map([['D:\\docs\\a.md', '原文'], ['D:\\docs\\b.md', '第二篇']]);
  const dialogs = [];
  const errors = [];
  const directories = [];
  const suggestedPaths = [];
  const openOptions = [];
  const images = [];
  const copies = [];
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
  });
  answerDialogs(dialogs, errors);
  globalThis.window = {
    __TAURI_INTERNALS__: {
      plugins: { path: { sep: win32.sep } },
      async invoke(command, args, options) {
        switch (command) {
          case 'store_image':
            images.push({
              path: decodeURIComponent(options.headers['x-document']),
              name: options.headers['x-image-name'],
              data: args,
            });
            return;
          case 'copy_image_assets':
            copies.push(args);
            return;
          case 'plugin:dialog|save':
            suggestedPaths.push(args.options.defaultPath);
            return dialogs.shift();
          case 'plugin:dialog|open':
            openOptions.push(args.options);
            return dialogs.shift();
          case 'plugin:path|resolve_directory': return 'D:\\我的文档';
          case 'plugin:path|join': return win32.join(...args.paths);
          case 'plugin:path|dirname': return win32.dirname(args.path);
          case 'plugin:fs|mkdir': return directories.push(args.path);
          case 'plugin:fs|read_dir':
            return [
              { name: 'nested', isDirectory: true },
              { name: 'link.md', isFile: true, isSymlink: true },
              { name: 'a.md', isFile: true },
              { name: 'report.pdf', isFile: true },
            ];
          case 'plugin:fs|read_text_file':
            if (!disk.has(args.path)) throw new Error('文件不存在');
            return new TextEncoder().encode(disk.get(args.path));
          case 'plugin:fs|write_text_file': {
            const path = decodeURIComponent(options.headers.path);
            if (JSON.parse(options.headers.options).createNew && disk.has(path)) throw new Error('已存在');
            return disk.set(path, new TextDecoder().decode(args));
          }
          case 'trash_item': return disk.delete(args.path);
          default: throw new Error(command);
        }
      },
    },
  };
  return { files: useFileStore(createPinia()), disk, dialogs, errors, directories, suggestedPaths, openOptions, images, copies };
}

test('切换文档可放弃切换，保存前检查外部修改，另存为保留原件', async () => {
  const { files, disk, dialogs, errors } = workspace();
  dialogs.push('D:\\docs\\a.md', 'D:\\docs\\b.md', '取消');
  await files.openFile();
  assert.equal(files.initialText, '原文');
  files.text = '草稿';
  await files.openFile();
  assert.equal(files.fileName, 'a.md');
  assert.equal(files.isEdit, true);
  disk.set('D:\\docs\\a.md', '外部修改');
  dialogs.push('取消', '覆盖', 'D:\\docs\\另存.md');
  await files.save();
  assert.equal(disk.get('D:\\docs\\a.md'), '外部修改');
  await files.save();
  assert.equal(files.isEdit, false);
  files.text = '新内容';
  await files.saveAs();
  assert.equal(disk.get('D:\\docs\\a.md'), '草稿');
  assert.equal(disk.get('D:\\docs\\另存.md'), '新内容');
  assert.deepEqual(errors, []);
});

test('重新选择当前笔记仅在磁盘正文变化时重建编辑器，打开文件对话框行为一致', async () => {
  const { files, dialogs, disk, errors } = workspace();
  localStorage.setItem('defaultDirectory', 'D:\\docs');
  await files.restore();
  const note = entry('D:\\docs\\a.md');
  await files.select(note);
  const id = files.documentId;
  files.text = '保存后的正文';
  await files.save();
  await files.select(note);
  assert.equal(files.documentId, id);
  assert.equal(files.text, '保存后的正文');
  const revision = files.revision;
  disk.set(note.path, '外部修改');
  await files.select(note);
  assert.equal(files.documentId, id + 1);
  assert.equal(files.initialText, '外部修改');
  assert.equal(files.text, '外部修改');
  assert.equal(files.isEdit, false);
  assert.ok(files.revision > revision);
  disk.set(note.path, '再次修改');
  dialogs.push(note.path);
  await files.openFile();
  assert.equal(files.documentId, id + 2);
  assert.equal(files.text, '再次修改');
  assert.deepEqual(errors, []);
});

test('重新打开当前笔记保留读盘前和读盘期间的未保存修改', async () => {
  const { files, dialogs, disk, errors } = workspace();
  const path = 'D:\\docs\\a.md';
  dialogs.push(path, path, path);
  await files.openFile();
  const id = files.documentId;
  disk.set(path, '外部修改');
  const invoke = window.__TAURI_INTERNALS__.invoke;
  let reads = 0;
  window.__TAURI_INTERNALS__.invoke = async (command, ...args) => {
    const result = await invoke(command, ...args);
    if (command === 'plugin:fs|read_text_file') {
      reads++;
      files.text = '读盘时继续输入';
    }
    return result;
  };
  await files.openFile();
  assert.equal(files.text, '读盘时继续输入');
  files.text = '未保存的修改';
  await files.openFile();
  assert.equal(reads, 1);
  assert.equal(files.text, '未保存的修改');
  assert.equal(files.isEdit, true);
  assert.equal(files.documentId, id);
  assert.equal(files.initialText, '原文');
  assert.deepEqual(errors, []);
});

test('定位笔记按需展开全部上级目录，保留当前文档和未保存修改', async () => {
  const { files, errors } = workspace();
  localStorage.setItem('defaultDirectory', 'D:\\docs');
  await files.restore();
  await files.select(entry('D:\\docs\\a.md'));
  files.text = '未保存';
  const id = files.documentId;
  await files.toggle(files.tree);
  const target = entry('D:\\docs\\nested\\nested\\a.md');
  assert.equal(await files.locate(target), true);
  assert.deepEqual([...files.expanded], ['D:\\docs', 'D:\\docs\\nested', 'D:\\docs\\nested\\nested']);
  assert.equal(await files.locate(entry('D:\\其他目录\\a.md')), false);
  assert.equal(await files.locate(entry('D:\\docs\\不存在.md')), false);
  assert.equal(files.current.path, 'D:\\docs\\a.md');
  assert.equal(files.documentId, id);
  assert.equal(files.text, '未保存');
  assert.equal(files.isEdit, true);
  assert.deepEqual(errors, []);
});

test('恢复默认目录内的笔记、新建不覆盖、回收站需要确认', async () => {
  const { files, dialogs, disk, openOptions, errors } = workspace();
  localStorage.setItem('defaultDirectory', 'D:\\docs');
  dialogs.push('D:\\docs\\a.md', '取消', '移到回收站');
  await files.openFile();
  assert.equal(openOptions[0].defaultPath, 'D:\\docs');
  const restored = useFileStore(createPinia());
  await restored.restore();
  assert.equal(restored.text, '原文');
  await restored.create(restored.tree, 'file', 'a.md');
  assert.match(errors.pop(), /已存在/);
  assert.equal(disk.get('D:\\docs\\a.md'), '原文');
  await restored.trash(restored.current);
  assert.equal(restored.fileName, 'a.md');
  await restored.trash(restored.current);
  assert.equal(restored.tree.children.some(item => item.fileName === 'a.md'), false);
  assert.equal(disk.has('D:\\docs\\a.md'), false);
  assert.deepEqual(errors, []);
});

test('树形导航不跟随符号链接，新建文件夹不接受跨目录路径', async () => {
  const { files, directories, errors } = workspace();
  localStorage.setItem('defaultDirectory', 'D:\\docs');
  await files.restore();
  const [folder, note] = files.tree.children;
  assert.deepEqual(files.tree.children.map(item => item.fileName), ['nested', 'a.md']);
  await files.select(folder);
  assert.ok(files.expanded.has(folder.path));
  await files.create(folder, 'directory', '..\\outside');
  assert.match(errors.pop(), /不能包含路径/);
  await files.create(folder, 'directory', 'new');
  assert.deepEqual(directories, ['D:\\docs', 'D:\\docs\\nested\\new']);
  await files.toggle(folder);
  assert.equal(files.expanded.has(folder.path), false);
  await files.select(note);
  assert.equal(files.text, '原文');
  assert.deepEqual(errors, []);
});

test('新建草稿可取消，确认后原文件保持不变，首次保存选择位置', async () => {
  const { files, dialogs, disk, errors } = workspace();
  dialogs.push('D:\\docs\\a.md', '取消', '放弃修改', 'D:\\docs\\新笔记.md');
  await files.openFile();
  files.text = '临时修改';
  const previous = files.documentId;
  await files.newDraft();
  assert.equal(files.documentId, previous);
  assert.equal(files.text, '临时修改');
  await files.newDraft();
  assert.equal(files.documentId, previous + 1);
  assert.equal(files.current, undefined);
  assert.equal(files.text, '');
  assert.equal(files.isEdit, false);
  assert.equal(disk.size, 2);
  files.text = '# 新笔记';
  await files.save();
  assert.equal(disk.get('D:\\docs\\新笔记.md'), '# 新笔记');
  assert.equal(disk.get('D:\\docs\\a.md'), '原文');
  assert.deepEqual(errors, []);
});

const png = new File([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)], '截图.png', { type: 'image/png' });

test('新文档和文件夹默认在系统文档/docupress，设置中仍可指定其他目录', async () => {
  const { files, directories, suggestedPaths, dialogs, errors } = workspace();
  await files.restore();
  assert.deepEqual(directories, ['D:\\我的文档\\docupress']);
  await files.create(files.tree, 'directory', '写作');
  assert.ok(directories.includes('D:\\我的文档\\docupress\\写作'));
  dialogs.push(null, null);
  await files.save();
  assert.equal(suggestedPaths[0], 'D:\\我的文档\\docupress\\未命名.md');
  localStorage.setItem('defaultDirectory', 'D:\\其他目录');
  await files.save();
  assert.equal(suggestedPaths[1], 'D:\\其他目录\\未命名.md');
  assert.deepEqual(errors, []);
});

test('草稿导入同名图片生成不同相对路径，取消保存不丢预览，换目录只复制正文仍引用的图片', async () => {
  const { files, directories, suggestedPaths, images, dialogs, disk, copies, errors } = workspace();
  const result = await files.importImages([png, png]);
  assert.equal(disk.size, 2);
  assert.equal(files.current, undefined);
  assert.equal(files.imageBase, 'D:\\我的文档\\docupress\\未命名.md');
  assert.equal(directories[0], 'D:\\我的文档\\docupress');
  assert.notEqual(result[0], result[1]);
  assert.match(result[0], /^assets\/image-[0-9a-f-]{36}\.png$/);
  assert.equal(images[0].path, files.imageBase);
  assert.equal(images[0].name, result[0].slice(7));
  assert.deepEqual(images[0].data, new Uint8Array(await png.arrayBuffer()));
  files.text = '![图](' + result[0] + ')\n![重复](' + result[0] + ')\n![其他](assets/sample.png)';
  dialogs.push(null, 'D:\\新笔记\\日记.md');
  await files.save();
  assert.equal(suggestedPaths[0], images[0].path);
  assert.equal(files.imageBase, images[0].path);
  assert.equal(files.isEdit, true);
  assert.equal(copies.length, 0);
  await files.save();
  assert.deepEqual(copies, [{
    fromDocument: images[0].path, toDocument: 'D:\\新笔记\\日记.md', names: [images[0].name],
  }]);
  assert.equal(files.imageBase, 'D:\\新笔记\\日记.md');
  assert.equal(disk.get(files.imageBase), files.text);
  assert.deepEqual(errors, []);
});

test('已有文档的图片始终跟随文件，另存到同目录不复制，另存到新目录保留原文', async () => {
  const { files, images, dialogs, copies, errors, disk } = workspace();
  dialogs.push('D:\\docs\\a.md', 'D:\\docs\\c.md', 'D:\\docs2\\c.md');
  await files.openFile();
  const [path] = await files.importImages([new File(['jpeg'], '截图.JPEG', { type: 'image/jpeg' })]);
  assert.equal(images[0].path, 'D:\\docs\\a.md');
  assert.match(path, /\.jpg$/);
  files.text = '![截图](' + path + ')';
  await files.saveAs();
  assert.equal(copies.length, 0);
  await files.saveAs();
  assert.equal(copies[0].fromDocument, 'D:\\docs\\c.md');
  assert.equal(copies[0].toDocument, 'D:\\docs2\\c.md');
  assert.equal(disk.get('D:\\docs2\\c.md'), disk.get('D:\\docs\\c.md'));
  assert.equal(disk.get('D:\\docs\\a.md'), '原文');
  assert.deepEqual(errors, []);
});

test('导入失败不改变正文，资源复制失败不写目标文档或切换当前文件', async () => {
  const { files, dialogs, disk, errors } = workspace();
  dialogs.push('D:\\docs\\a.md', 'D:\\elsewhere\\b.md');
  disk.set('D:\\elsewhere\\b.md', '第二篇');
  await files.openFile();
  const original = window.__TAURI_INTERNALS__.invoke;
  window.__TAURI_INTERNALS__.invoke = async (command, ...args) => {
    if (command === 'store_image' || command === 'copy_image_assets') throw new Error('写入失败');
    return original(command, ...args);
  };
  await assert.rejects(files.importImages([png]), /写入失败/);
  assert.equal(files.importing, false);
  assert.equal(files.busy, false);
  assert.equal(files.text, '原文');
  files.text = '![图片](assets/image-a1111111-aaaa-4aaa-8aaa-123456789abc.png)';
  await files.saveAs();
  assert.match(errors.pop(), /写入失败/);
  assert.equal(files.fileName, 'a.md');
  assert.equal(files.isEdit, true);
  assert.equal(disk.get('D:\\elsewhere\\b.md'), '第二篇');
});

test('从当前笔记库打开外部文件，不更换根目录也不把外部文件加入树中', async () => {
  const { files, dialogs, openOptions, errors } = workspace();
  await files.restore();
  const root = 'D:\\我的文档\\docupress';
  const children = files.tree.children.map(item => item.path);
  localStorage.setItem('defaultDirectory', 'D:\\其他目录');
  dialogs.push('D:\\docs\\b.md');
  await files.openFile();
  assert.equal(openOptions[0].defaultPath, root);
  assert.ok(!openOptions[0].directory && !openOptions[0].multiple);
  assert.equal(files.root, root);
  assert.deepEqual(files.tree.children.map(item => item.path), children);
  assert.equal(files.current.path, 'D:\\docs\\b.md');
  assert.equal(files.text, '第二篇');
  assert.deepEqual(errors, []);
});

test('打开外部文件后新笔记仍默认保存到文档下的 docupress，兼容没有文件名的截图', async () => {
  const { files, dialogs, suggestedPaths } = workspace();
  await files.restore();
  dialogs.push('D:\\docs\\a.md', null);
  await files.openFile();
  await files.newDraft();
  await files.save();
  assert.equal(suggestedPaths[0], 'D:\\我的文档\\docupress\\未命名.md');
  const [path] = await files.importImages([new File([png], '', { type: 'image/x-png' })]);
  assert.match(path, /^assets\/image-.+\.png$/);
  assert.equal(files.imageBase, 'D:\\我的文档\\docupress\\未命名.md');
});

test('取消导出或选错扩展名时不写入，编辑中的草稿仍然标记为未保存', async () => {
  const { files, dialogs, disk, suggestedPaths } = workspace();
  files.text = '刚输入的内容';
  let started = 0;
  dialogs.push(null, 'D:\\docs\\a.md');
  assert.equal(await exportNote('pdf', () => started++), null);
  assert.equal(await exportNote('html', () => started++), null);
  assert.deepEqual(suggestedPaths, [
    'D:\\我的文档\\docupress\\未命名.pdf',
    'D:\\我的文档\\docupress\\未命名.html',
  ]);
  assert.equal(started, 0);
  assert.equal(files.isEdit, true);
  assert.equal(files.text, '刚输入的内容');
  assert.equal(disk.get('D:\\docs\\a.md'), '原文');
});
