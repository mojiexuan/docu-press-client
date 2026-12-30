import { answerDialogs } from './dialog-helper.mjs';
import assert from 'node:assert/strict';
import { win32 } from 'node:path';
import test from 'node:test';
import { createPinia } from 'pinia';
import useFileStore from '../src/app/stores/file.ts';
import { entry } from '../src/app/stores/tree.ts';

const documents = 'D:\\我的文档';
const root = win32.join(documents, 'docupress');
const path = (...parts) => win32.join(root, ...parts);
const nested = path('草稿', '子目录', '记录.md');
const image = 'image-a1111111-aaaa-4aaa-8aaa-123456789abc.png';
const original = '![截图](assets/' + image + ')';

async function workspace() {
  const previous = { path: 'D:\\其他目录', type: 'directory' };
  const storage = new Map([['root', JSON.stringify(previous)]]);
  // null 表示目录，字符串表示文件内容。
  const disk = new Map([
    [previous.path, null], [root, null], [path('首页.md'), '首页'],
    [path('草稿'), null], [path('草稿', '子目录'), null], [path('归档'), null],
    [path('草稿', '正文.markdown'), original], [path('图片.png'), '图片'],
    [nested, '深层笔记'], [win32.join(previous.path, '外部.md'), '外部笔记'],
  ]);
  const reads = [], moves = [], copies = [], trashed = [], dialogs = [], errors = [];
  const subtree = source => [...disk].filter(([key]) => key === source || key.startsWith(source + win32.sep));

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
          case 'plugin:path|resolve_directory': return documents;
          case 'plugin:path|join': return win32.join(...args.paths);
          case 'plugin:path|dirname': return win32.dirname(args.path);
          case 'list_notes':
            assert.deepEqual(args, { root });
            return subtree(args.root)
              .filter(([key, data]) => data !== null && /\.(md|markdown)$/i.test(key))
              .map(([key], index) => ({ path: key, modified: 1700000000000 + index }));
          case 'plugin:fs|mkdir':
            if (disk.has(args.path) && !args.options?.recursive) throw new Error('已存在');
            return disk.set(args.path, null);
          case 'plugin:fs|read_dir':
            reads.push(args.path);
            if (disk.get(args.path) !== null) throw new Error('目录不存在');
            return [...disk].filter(([key]) => win32.dirname(key) === args.path)
              .map(([key, data]) => ({ name: win32.basename(key), isDirectory: data === null, isFile: data !== null }));
          case 'plugin:fs|read_text_file':
            if (typeof disk.get(args.path) !== 'string') throw new Error('文件不存在');
            return new TextEncoder().encode(disk.get(args.path));
          case 'plugin:fs|write_text_file': {
            const key = decodeURIComponent(options.headers.path);
            if (JSON.parse(options.headers.options).createNew && disk.has(key)) throw new Error('已存在');
            return disk.set(key, new TextDecoder().decode(args));
          }
          case 'copy_image_assets': return copies.push(args);
          case 'move_item': {
            moves.push(args);
            const { source, destination } = args;
            if (!disk.has(source) || disk.has(destination)) throw new Error('文件不存在或已重名');
            for (const [key, data] of subtree(source)) {
              disk.delete(key);
              disk.set(destination + key.slice(source.length), data);
            }
            return;
          }
          case 'trash_item':
            trashed.push(args);
            for (const [key] of subtree(args.path)) disk.delete(key);
            return;
          default: throw new Error(command);
        }
      },
    },
  };
  const files = useFileStore(createPinia());
  await files.restore();
  const item = (...parts) => parts.reduce((parent, name) => parent.children.find(child => child.fileName === name), files.tree);
  return { files, item, disk, reads, moves, copies, trashed, dialogs, errors };
}

// 每项操作都从一个只加载了根目录的全新列表开始，不能依赖先前选择时展开的目录。
async function flatList() {
  const state = await workspace();
  const notes = await state.files.listNotes();
  assert.deepEqual(notes.map(note => note.path).sort(), [path('首页.md'), path('草稿', '正文.markdown'), nested].sort());
  const note = notes.find(item => item.path === nested);
  assert.equal(note.modified, 1700000000002);
  assert.deepEqual(state.reads, [root]);
  assert.equal(state.item('草稿').children, undefined);
  return { ...state, note: entry(note.path) };
}

test('扁平列表可直接选择未展开的深层笔记，只读取相关祖先目录', async () => {
  const { files, note, item, errors } = await flatList();
  await files.select(note);
  assert.equal(files.current.path, nested);
  assert.equal(files.text, '深层笔记');
  assert.equal(item('草稿', '子目录', '记录.md').path, nested);
  assert.equal(item('归档').children, undefined);
  assert.deepEqual(errors, []);
});

test('扁平列表可直接改名未展开的笔记，重新列出时路径已更新', async () => {
  const { files, note, disk, errors } = await flatList();
  assert.equal(await files.rename(note, '改名'), true);
  const destination = path('草稿', '子目录', '改名.md');
  assert.equal(disk.get(destination), '深层笔记');
  const paths = (await files.listNotes()).map(item => item.path);
  assert.ok(paths.includes(destination) && !paths.includes(nested));
  assert.deepEqual(errors, []);
});

test('扁平列表可直接移动未展开的笔记', async () => {
  const { files, note, item, moves, errors } = await flatList();
  assert.equal(await files.move(note, item('归档')), true);
  assert.deepEqual(moves, [{ root, source: nested, destination: path('归档', '记录.md') }]);
  assert.deepEqual(errors, []);
});

test('扁平列表可直接将未展开的笔记移到回收站', async () => {
  const { files, note, trashed, dialogs, errors } = await flatList();
  dialogs.push('移到回收站');
  await files.trash(note);
  assert.deepEqual(trashed, [{ root, path: nested }]);
  assert.equal((await files.listNotes()).some(item => item.path === nested), false);
  assert.deepEqual(errors, []);
});

test('启动打开默认笔记库，展开时才读取子目录，刷新保留已展开的分支', async () => {
  const { files, item, reads, disk, errors } = await workspace();
  assert.equal(files.tree.path, root);
  assert.deepEqual(reads, [root]);
  assert.equal(item('图片.png'), undefined);
  assert.equal(item('草稿').children, undefined);
  await files.select(item('草稿'));
  assert.ok(files.expanded.has(path('草稿')));
  assert.deepEqual(reads, [root, path('草稿')]);
  await files.expand(item('草稿', '子目录'));
  disk.set(path('草稿', '子目录', '外部.md'), '外部写入');
  await files.refresh();
  await files.select(item('草稿', '子目录', '外部.md'));
  assert.equal(files.text, '外部写入');
  await files.toggle(item('草稿'));
  assert.equal(files.expanded.has(path('草稿')), false);
  assert.equal(files.current.path, path('草稿', '子目录', '外部.md'));
  assert.deepEqual(errors, []);
});

test('新建目录和笔记自动补 .md，重名和非法路径不能覆盖文件或越过笔记库', async () => {
  const { files, item, disk, moves } = await workspace();
  assert.equal(await files.create(files.tree, 'directory', '日记'), true);
  await files.expand(item('日记'));
  assert.equal(await files.create(item('日记'), 'file', '周一'), true);
  assert.equal(item('日记', '周一.md').path, path('日记', '周一.md'));
  assert.equal(disk.get(path('日记', '周一.md')), '');
  assert.equal(await files.create(files.tree, 'file', '首页'), false);
  assert.equal(await files.create(files.tree, 'directory', '..\\越界'), false);
  assert.equal(await files.rename(item('首页.md'), '../越界'), false);
  await files.expand(item('草稿'));
  assert.equal(await files.move(item('草稿'), item('草稿', '子目录')), false);
  const outside = { ...files.tree, path: root + '-其他' };
  assert.equal(await files.move(item('首页.md'), outside), false);
  assert.deepEqual(moves, []);
  assert.equal(disk.get(path('首页.md')), '首页');
  assert.equal(disk.has(win32.join(documents, '越界')), false);
});

test('活动笔记改名保留扩展名，跨目录移动复制图片并保留未保存的编辑', async () => {
  const { files, item, disk, moves, copies, errors } = await workspace();
  await files.expand(item('草稿'));
  await files.select(item('草稿', '正文.markdown'));
  const id = files.documentId;
  files.text += '\n新内容';
  const source = path('草稿', '草稿一.markdown');
  const destination = path('归档', '草稿一.markdown');
  assert.equal(await files.rename(item('草稿', '正文.markdown'), '草稿一'), true);
  assert.equal(files.current.path, source);
  assert.equal(await files.move(item('草稿', '草稿一.markdown'), item('归档')), true);
  assert.deepEqual(moves.at(-1), { root, source, destination });
  assert.deepEqual(copies, [{ fromDocument: source, toDocument: destination, names: [image] }]);
  assert.equal(files.imageBase, destination);
  assert.equal(files.documentId, id);
  assert.equal(files.isEdit, true);
  assert.equal(files.text, original + '\n新内容');
  assert.equal(disk.get(destination), original);
  await files.save();
  assert.equal(disk.get(destination), original + '\n新内容');
  assert.equal(disk.has(source), false);
  assert.deepEqual(errors, []);
});

test('祖先文件夹改名和移动后，编辑中的笔记路径同步变化且不会重新加载', async () => {
  const { files, item, disk, errors } = await workspace();
  await files.expand(item('草稿'));
  await files.select(item('草稿', '正文.markdown'));
  const id = files.documentId;
  files.text = '未保存';
  assert.equal(await files.rename(item('草稿'), '旅行'), true);
  assert.equal(files.current.path, path('旅行', '正文.markdown'));
  assert.equal(await files.move(item('旅行'), item('归档')), true);
  assert.equal(files.current.path, path('归档', '旅行', '正文.markdown'));
  assert.equal(disk.get(files.current.path), original);
  assert.equal(files.documentId, id);
  assert.equal(files.text, '未保存');
  assert.equal(files.isEdit, true);
  assert.deepEqual(errors, []);
});

test('含编辑中笔记的文件夹移到回收站，两次确认均可取消', async () => {
  const { files, item, disk, trashed, dialogs, errors } = await workspace();
  await files.expand(item('草稿'));
  await files.select(item('草稿', '正文.markdown'));
  files.text = '未保存';
  dialogs.push('取消', '移到回收站', '取消');
  await files.trash(item('草稿'));
  await files.trash(item('草稿'));
  assert.deepEqual(dialogs, []);
  assert.deepEqual(trashed, []);
  assert.equal(files.text, '未保存');
  dialogs.push('移到回收站', '放弃修改');
  await files.trash(item('草稿'));
  assert.deepEqual(trashed, [{ root, path: path('草稿') }]);
  assert.equal(files.current, undefined);
  assert.equal(files.isEdit, false);
  assert.equal(item('草稿'), undefined);
  assert.equal(disk.has(path('草稿', '正文.markdown')), false);
  assert.deepEqual(errors, []);
});

test('移动笔记时分别解析草稿和原件，只复制实际引用的资源', async () => {
  const { files, item, disk, copies } = await workspace();
  const draft = image.replace('a111', 'b222');
  const example = image.replace('a111', 'c333');
  disk.set(path('草稿', '正文.markdown'), '![旧][图]\n\n[图]: assets/' + image + '\n\n~~~md\n![示例](assets/' + example + ')');
  await files.expand(item('草稿'));
  await files.select(item('草稿', '正文.markdown'));
  files.text = '::: tip\n![新][图]\n:::\n\n[图]: ./assets/' + draft + '?v=1';
  assert.ok(await files.move(item('草稿', '正文.markdown'), item('归档')));
  assert.deepEqual(copies[0].names, [image, draft]);
});
