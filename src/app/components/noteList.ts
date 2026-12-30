import type { FileType } from '../../types/global';
import { compareEntries } from '../stores/tree.ts';

export const orders = ['modified-desc', 'modified-asc', 'name-asc', 'name-desc'] as const;
export type Order = typeof orders[number];
export type ListEntry = { item: FileType; modified: number };

export function savedOrder(value: string | null): Order {
  return orders.find(order => order === value) ?? 'modified-desc';
}

function rank(item: FileType, root: string, query: string) {
  if (!query) return 0;
  const name = item.name.toLowerCase();
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  if (item.fileName.toLowerCase().includes(query)) return 2;
  const relative = item.path.slice(root.length).replaceAll('\\', '/').toLowerCase();
  if (relative.includes(query) || query.split(/\s+/).every(word => relative.includes(word))) return 3;
  // 快速打开也允许只输入文件名中按先后顺序出现的几个字。
  let offset = 0;
  for (const letter of query) {
    const index = name.indexOf(letter, offset);
    if (index < 0) return -1;
    offset = index + letter.length;
  }
  return 4;
}

export function arrangeNotes(items: ListEntry[], root: string, filter: string, order: Order) {
  const query = filter.trim().replaceAll('\\', '/').toLowerCase();
  const direction = order.endsWith('-desc') ? -1 : 1;
  const counts = new Map<string, number>();
  const rows = [];
  for (const { item, modified } of items) {
    const score = rank(item, root, query);
    if (score === -1) continue;
    const title = item.name.toLowerCase();
    counts.set(title, (counts.get(title) ?? 0) + 1);
    rows.push({ item, modified, score, title });
  }
  rows.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    const byName = compareEntries(a.item, b.item) || a.item.path.localeCompare(b.item.path, 'zh-CN');
    if (order.startsWith('name')) return direction * byName;
    return direction * (a.modified - b.modified) || byName;
  });
  return rows.map(({ item, modified, score, title }) => ({
    item, modified, showFolder: score === 3 || counts.get(title)! > 1,
  }));
}
