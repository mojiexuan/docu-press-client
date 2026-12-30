import { watchImmediate, type WatchEvent } from '@tauri-apps/plugin-fs';

function affectsNotes({ type, paths }: WatchEvent) {
  if (typeof type === 'string') return type === 'any';
  if ('access' in type) return false;
  const markdown = paths.some(path => /\.(?:md|markdown)$/i.test(path));
  if ('modify' in type) {
    // 重命名事件不区分文件和目录。读取列表及预览产生的访问时间更新无需刷新。
    if (type.modify.kind === 'rename') return true;
    if (type.modify.kind === 'metadata' && type.modify.mode !== 'write-time') return false;
    return markdown;
  }
  const { kind } = 'create' in type ? type.create : type.remove;
  return kind === 'folder' || kind === 'any' || markdown;
}

export function watchNotes(root: string, onChange: () => void): () => void {
  if (!root) return () => {};
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pending = watchImmediate(root, event => {
    if (stopped || !affectsNotes(event)) return;
    clearTimeout(timer);
    timer = setTimeout(onChange, 200);
  }, { recursive: true }).catch(() => undefined);

  return () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    // 切换笔记目录时，旧目录的监听可能还在注册中。
    void pending.then(unwatch => unwatch?.());
  };
}
