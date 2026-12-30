import { extractExcerpt } from 'markdown-it-docu-press/editor';
import { markdownOptions } from '../markdownOptions.ts';

const dateFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });

export function noteDate(modified: number) {
  return Number.isFinite(modified) && modified > 0 ? dateFormat.format(modified) : '';
}

export function shortDate(modified: number, now = new Date()) {
  if (!Number.isFinite(modified) || modified <= 0) return '';
  const date = new Date(modified);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (date.toDateString() === today.toDateString()) return date.toTimeString().slice(0, 5);
  today.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return '昨天';
  return now.getFullYear() === date.getFullYear()
    ? (date.getMonth() + 1) + '月' + date.getDate() + '日' : noteDate(modified);
}

export function noteLocation(path: string, root: string) {
  const full = path.replaceAll('\\', '/');
  const base = root.replaceAll('\\', '/').replace(/\/+$/, '') + '/';
  const prefix = full.slice(0, base.length);
  const underRoot = prefix === base || (path.includes('\\') && prefix.toLowerCase() === base.toLowerCase());
  const slash = full.lastIndexOf('/');
  return {
    title: full.slice(slash + 1).replace(/\.(?:markdown|md)$/i, ''),
    folder: root && underRoot ? full.slice(base.length, slash) : '',
  };
}

export function noteExcerpt(source: string, title: string) {
  return extractExcerpt(source, title, markdownOptions);
}

// 同一列表共享一个观察器，隐藏侧栏时也会停止为不可见条目发起读取。
const listeners = new WeakMap<Element, (visible: boolean) => void>();
let observer: IntersectionObserver | undefined;

export function observeNote(element: Element, update: (visible: boolean) => void) {
  observer ??= new IntersectionObserver(entries => {
    for (const entry of entries) listeners.get(entry.target)?.(entry.isIntersecting);
  });
  listeners.set(element, update);
  observer.observe(element);
  return () => {
    observer?.unobserve(element);
    listeners.delete(element);
  };
}
