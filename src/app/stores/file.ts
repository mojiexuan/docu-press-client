import { invoke } from '@tauri-apps/api/core';
import { dirname, join, sep } from '@tauri-apps/api/path';
import { open, save as chooseSavePath } from '@tauri-apps/plugin-dialog';
import { showDialog, showError } from '../../dialog.ts';
import { mkdir, readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { revealItemInDir } from '@tauri-apps/plugin-opener';
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { FileType } from '../../types/global';
import { preferences } from '../../preferences.ts';
import { ensureStorageDirectory, storageDirectory } from '../../storage.ts';
import { copyImages, storeImages } from './assets.ts';
import {
  compareEntries, contains, entry, findNode, itemName, markdown, readChildren, relocate, samePath,
} from './tree.ts';

const filters = [{ name: 'Markdown', extensions: ['md', 'markdown'] }];

export default defineStore('file', () => {
  const tree = ref<FileType>();
  const revision = ref(0);
  const root = computed(() => tree.value?.path ?? '');
  const expanded = ref(new Set<string>());
  const current = ref<FileType>();
  // 未保存的笔记也可以插图。首次插图后固定相对路径的基准，直到保存或切换文档。
  const draftPath = ref('');
  const imageBase = computed(() => current.value?.path || draftPath.value);
  const fileName = computed(() => current.value?.fileName ?? '');

  // 保存和移动只更新路径或快照，不重建编辑器。
  const documentId = ref(0);
  const initialText = ref('');
  const text = ref('');
  const savedText = ref('');
  const isEdit = computed(() => text.value !== savedText.value);
  const busy = ref(false);
  const importing = ref(false);

  async function run(action: () => Promise<void | boolean>) {
    if (busy.value) return false;
    busy.value = true;
    try {
      return (await action()) !== false;
    } catch (error) {
      await showError('文件操作失败', error);
      return false;
    } finally {
      busy.value = false;
    }
  }

  async function canDiscard() {
    return !isEdit.value || await showDialog({
      kind: 'discard', title: '放弃未保存的修改？',
      message: '“' + (fileName.value || '未命名') + '”中的修改将丢失。', action: '放弃修改',
    });
  }

  function remember() {
    if (current.value) localStorage.setItem('root', JSON.stringify({ type: 'file', path: current.value.path }));
    else localStorage.removeItem('root');
  }

  function setDocument(file?: FileType, content = '') {
    current.value = file;
    draftPath.value = '';
    initialText.value = text.value = savedText.value = content;
    documentId.value++;
    remember();
  }

  async function setRoot(path: string) {
    const folder = entry(path, true);
    await readChildren(folder);
    tree.value = folder;
    expanded.value = new Set([folder.path]);
    revision.value++;
  }

  function requireNode(item: FileType) {
    const node = findNode(tree.value, item.path);
    if (!node || node.type !== item.type) throw new Error('文件树已变化，请刷新后重试。');
    return node;
  }

  async function showFolder(item: FileType) {
    const folder = requireNode(item);
    if (folder.type !== 'directory') throw new Error('请选择目标文件夹。');
    await readChildren(folder, expanded.value.has(folder.path) ? undefined : expanded.value);
    expanded.value.add(folder.path);
    return folder;
  }

  const expand = (item: FileType) => run(async () => { await showFolder(item); });
  const toggle = (item: FileType) => run(async () => {
    if (!expanded.value.delete(item.path)) await showFolder(item);
  });
  const refresh = () => run(async () => {
    if (!tree.value) return setRoot(await ensureStorageDirectory());
    await readChildren(tree.value, expanded.value);
    revision.value++;
    for (const path of expanded.value) {
      if (!findNode(tree.value, path)) expanded.value.delete(path);
    }
  });

  // 列表只需路径和修改时间。读取摘要、加载树节点都留到用户实际需要时。
  async function listNotes() {
    if (!root.value) return [];
    return invoke<{ path: string; modified: number }[]>('list_notes', { root: root.value });
  }

  async function revealInTree(path: string, expand = true) {
    let node = tree.value;
    if (!node || !contains(node.path, path)) return;
    const parts = path.slice(node.path.length).split(sep()).filter(Boolean);
    for (const part of parts) {
      if (node.type !== 'directory') return;
      if (!node.children || !node.children.some(child => samePath(child.fileName, part))) await readChildren(node);
      if (expand) expanded.value.add(node.path);
      node = node.children?.find(child => samePath(child.fileName, part));
      if (!node) return;
    }
  }

  async function resolveItem(item: FileType) {
    if (!findNode(tree.value, item.path)) await revealInTree(item.path, false);
    return requireNode(item);
  }

  const locate = (item: FileType) => run(async () => {
    await revealInTree(item.path);
    return findNode(tree.value, item.path)?.type === item.type;
  });

  async function load(path: string, fromDialog = false) {
    if (!markdown.test(path)) throw new Error('请选择 Markdown 文件。');
    const reopening = current.value && samePath(current.value.path, path);
    if (reopening && isEdit.value) return revealInTree(path);
    const content = await readTextFile(path);
    if (reopening) {
      // 读盘期间仍可编辑。磁盘未变化时保留原编辑器的光标和撤销历史。
      if (isEdit.value || content === savedText.value) return revealInTree(path);
    } else if (!(await canDiscard())) return false;
    setDocument(entry(path), content);
    if ((reopening || fromDialog) && contains(root.value, path)) revision.value++;
    await revealInTree(path);
  }

  const restore = () => run(async () => {
    await setRoot(await ensureStorageDirectory());
    if (!preferences.restoreLast) return;
    const stored = localStorage.getItem('root');
    if (!stored) return;
    try {
      const last = JSON.parse(stored);
      if (last?.type === 'file' && typeof last.path === 'string' && contains(root.value, last.path)) {
        return await load(last.path);
      }
    } catch {
      // 已移除的笔记不影响默认文件夹的使用。
    }
    localStorage.removeItem('root');
  });

  const openDefault = () => run(async () => {
    await setRoot(await ensureStorageDirectory());
    if (current.value) await revealInTree(current.value.path);
  });

  const openFile = () => run(async () => {
    const defaultPath = root.value || await storageDirectory();
    const path = await open({ title: '打开文件', defaultPath, filters });
    return path ? load(path, true) : false;
  });

  const select = (item: FileType) => item.type === 'directory'
    ? toggle(item) : run(async () => load((await resolveItem(item)).path));

  const newDraft = () => run(async () => {
    if (!(await canDiscard())) return false;
    setDocument();
  });

  const create = (parent: FileType, type: FileType['type'], name: string) => run(async () => {
    const file = itemName(name, type, undefined, preferences.extension);
    const folder = await showFolder(parent);
    const path = await join(folder.path, file);
    if (folder.children!.some(child => samePath(child.path, path))) throw new Error('同名文件或文件夹已存在。');
    if (type === 'file' && !(await canDiscard())) return false;
    const previous = text.value;
    if (type === 'directory') await mkdir(path);
    else await writeTextFile(path, '', { createNew: true });
    folder.children!.push(entry(path, type === 'directory'));
    folder.children!.sort(compareEntries);
    revision.value++;
    if (type === 'file' && previous === text.value) setDocument(entry(path));
  });

  async function transfer(item: FileType, target: FileType, name: string) {
    const node = await resolveItem(item);
    const source = node.path;
    const parent = findNode(tree.value, await dirname(source));
    if (!parent || samePath(source, root.value)) throw new Error('不能移动或重命名根目录。');
    if (contains(source, target.path)) throw new Error('不能移动到自身或其子文件夹中。');
    const folder = requireNode(target);
    if (folder.type !== 'directory') throw new Error('请选择目标文件夹。');
    const destination = await join(folder.path, name);
    if (source === destination) return true;
    await readChildren(folder);
    if (folder.children!.some(child => child.path !== source && samePath(child.path, destination))) {
      throw new Error('目标位置已存在同名文件或文件夹。');
    }
    const active = current.value?.path;
    if (node.type === 'file' && !samePath(parent.path, folder.path)) {
      // 原件此时仍可读。也要带上尚未保存和磁盘原文中各自引用的导入图片。
      const disk = await readTextFile(source);
      const draft = active && samePath(active, source) && isEdit.value ? [text.value] : [];
      await copyImages(source, destination, disk, ...draft);
    }
    await invoke('move_item', { root: root.value, source, destination });

    const remap = (path: string) => contains(source, path) ? destination + path.slice(source.length) : path;
    if (active && contains(source, active)) {
      current.value = entry(remap(active));
      remember();
    }
    if (draftPath.value) draftPath.value = remap(draftPath.value);
    expanded.value = new Set([...expanded.value].map(remap));
    expanded.value.add(folder.path);
    parent.children = parent.children!.filter(child => child.path !== source);
    relocate(node, destination);
    folder.children!.push(node);
    folder.children!.sort(compareEntries);
    revision.value++;
    return true;
  }

  const rename = (item: FileType, name: string) => run(async () => {
    const node = await resolveItem(item);
    const parent = findNode(tree.value, await dirname(node.path));
    if (!parent) throw new Error('不能重命名根目录。');
    return transfer(node, parent, itemName(name, node.type, node));
  });

  const move = (item: FileType, parent: FileType) => run(() => transfer(item, parent, item.fileName));

  const trash = (item: FileType) => run(async () => {
    const node = await resolveItem(item);
    if (samePath(root.value, node.path)) throw new Error('不能删除根目录。');
    const parent = findNode(tree.value, await dirname(node.path));
    if (!parent) return false;
    const confirmed = await showDialog({
      kind: 'trash', title: '移到回收站？', message: node.fileName,
      detail: node.type === 'directory' ? '将同时移除文件夹内的所有内容，包括未显示的文件。' : undefined,
      action: '移到回收站',
    });
    if (!confirmed) return false;
    const path = current.value?.path;
    const active = path && contains(node.path, path);
    if (active && !(await canDiscard())) return false;
    const previous = text.value;
    await invoke('trash_item', { root: root.value, path: node.path });
    parent.children = parent.children!.filter(child => child.path !== node.path);
    revision.value++;
    for (const dir of expanded.value) {
      if (contains(node.path, dir)) expanded.value.delete(dir);
    }
    if (active && previous === text.value) setDocument();
    else if (active) {
      // 删除期间仍可能收到输入，保留新内容供另存。
      draftPath.value = path;
      current.value = undefined;
      savedText.value = '';
      remember();
    }
  });

  async function importImages(images: File[]) {
    if (busy.value) throw new Error('正在处理文件，请稍后再试');
    if (!images.length) return [];
    busy.value = importing.value = true;
    try {
      const base = imageBase.value || await join(await ensureStorageDirectory(), '未命名' + preferences.extension);
      const paths = await storeImages(base, images);
      if (!current.value) draftPath.value = base;
      return paths;
    } finally {
      busy.value = importing.value = false;
    }
  }

  async function choosePath() {
    const defaultPath = await join(await ensureStorageDirectory(), fileName.value || '未命名' + preferences.extension);
    const path = await chooseSavePath({ title: '另存为', filters, defaultPath });
    if (path && !markdown.test(path)) throw new Error('请使用 .md 或 .markdown 扩展名。');
    return path;
  }

  function write(asNew: boolean) {
    return run(async () => {
      const existing = current.value?.path;
      if (existing && !asNew && !isEdit.value) return;
      const path = asNew || !existing ? await choosePath() : existing;
      if (!path) return false;
      if (path === existing && (await readTextFile(path)) !== savedText.value) {
        const overwrite = await showDialog({
          kind: 'overwrite', title: '覆盖磁盘上的文件？',
          message: '“' + fileName.value + '”已被其他程序修改。覆盖后将丢失这些修改。', action: '覆盖',
        });
        if (!overwrite) return false;
      }
      const content = text.value;
      if (imageBase.value && path !== imageBase.value) await copyImages(imageBase.value, path, content);
      await writeTextFile(path, content, { create: path !== existing });
      savedText.value = content;
      if (contains(root.value, path)) revision.value++;
      if (path !== existing) {
        current.value = entry(path);
        draftPath.value = '';
        remember();
        await revealInTree(path);
      }
    });
  }

  const reveal = (file: FileType) => run(async () => {
    const item = file.path === current.value?.path ? current.value : await resolveItem(file);
    await revealItemInDir(item.path);
  });

  return {
    root, tree, expanded, revision, listNotes, current, fileName, documentId, initialText, text, isEdit, busy,
    imageBase, importImages, importing, expand, toggle, refresh, openDefault, create, rename, move,
    openFile, newDraft, select, locate, restore,
    save: () => write(false), saveAs: () => write(true), canDiscard, reveal, trash,
  };
});
