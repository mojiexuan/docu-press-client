import { sep } from '@tauri-apps/api/path';
import { readDir } from '@tauri-apps/plugin-fs';
import type { FileType } from '../../types/global';

export const markdown = /\.(md|markdown)$/i;
const collator = new Intl.Collator('zh-CN', { numeric: true });
const key = (path: string) => sep() === '\\' ? path.toLowerCase() : path;
const prefix = (path: string) => path.endsWith(sep()) ? path : path + sep();

export function samePath(a: string, b: string) {
  return key(a) === key(b);
}

export function contains(parent: string, path: string) {
  return !!parent && (samePath(parent, path) || key(path).startsWith(key(prefix(parent))));
}

export function entry(path: string, directory = false): FileType {
  const fileName = path.split(sep()).pop() || path;
  return {
    path, fileName,
    name: directory ? fileName : fileName.replace(markdown, ''),
    ext: directory ? '' : fileName.split('.').pop()!.toLowerCase(),
    type: directory ? 'directory' : 'file',
  };
}

export function itemName(input: string, type: FileType['type'], original?: FileType, extension = '.md') {
  let name = input.trim();
  if (!name || name === '.' || name === '..' || /[\\/:]/.test(name)) {
    throw new Error('名称不能为空，也不能包含路径。');
  }
  if (/[<>"|?*]/.test(name) || [...name].some(ch => ch.charCodeAt(0) < 32) || name.endsWith('.') ||
      /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) {
    throw new Error('名称含有系统保留的字符或名称，请换一个名字。');
  }
  if (type === 'file') {
    if (!name.replace(markdown, '').trim()) throw new Error('请输入笔记名称。');
    if (!markdown.test(name)) name += original?.fileName.match(markdown)?.[0] ?? extension;
  }
  return name;
}

export function compareEntries(a: FileType, b: FileType) {
  return a.type.localeCompare(b.type) || collator.compare(a.fileName, b.fileName);
}

export function findNode(root: FileType | undefined, path: string): FileType | undefined {
  if (!root || !contains(root.path, path)) return;
  let node: FileType | undefined = root;
  while (node && !samePath(node.path, path)) {
    node = node.children?.find(child => contains(child.path, path));
  }
  return node;
}

// 一次只取一层，保留未受影响的分支。显式刷新时也只递归展开中的目录。
export async function readChildren(parent: FileType, expanded?: Set<string>) {
  const entries = await readDir(parent.path);
  const previous = new Map(parent.children?.map(child => [child.path, child]));
  const children = entries
    .filter(item => !item.isSymlink && (item.isDirectory || (item.isFile && markdown.test(item.name))))
    .map(item => {
      const child = entry(prefix(parent.path) + item.name, item.isDirectory);
      const known = previous.get(child.path);
      return known?.type === child.type ? known : child;
    }).sort(compareEntries);
  parent.children = children;
  if (expanded) {
    for (const child of children) {
      if (child.type === 'directory' && expanded.has(child.path)) await readChildren(child, expanded);
    }
  }
}

export function relocate(node: FileType, path: string) {
  Object.assign(node, entry(path, node.type === 'directory'));
  for (const child of node.children ?? []) relocate(child, prefix(path) + child.fileName);
}
