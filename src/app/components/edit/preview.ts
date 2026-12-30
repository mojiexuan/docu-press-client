import { dirname, resolve } from '@tauri-apps/api/path';
import { readFile } from '@tauri-apps/plugin-fs';
import type { PreviewResult } from './preview.worker';

// 每个文档一个 Worker。编辑速度超过渲染速度时，只保留最新的一份待处理文本。
export function createPreview(apply: (result: PreviewResult) => void) {
  const worker = new Worker(new URL('./preview.worker.ts', import.meta.url), { type: 'module' });
  let pending: string | undefined;
  let running = false;
  let failed = false;

  function update(source: string) {
    if (failed) return;
    if (running) {
      pending = source;
      return;
    }
    running = true;
    worker.postMessage(source);
  }

  worker.onmessage = ({ data }: MessageEvent<PreviewResult>) => {
    running = false;
    if (pending === undefined) {
      apply(data);
    } else {
      const latest = pending;
      pending = undefined;
      update(latest);
    }
  };
  worker.onerror = () => {
    failed = true;
    apply({ error: '预览加载失败，请重新打开文档。' });
  };
  return { update, destroy: () => worker.terminate() };
}

const mimeTypes = new Map([
  ['png', 'image/png'], ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'],
  ['gif', 'image/gif'], ['webp', 'image/webp'], ['avif', 'image/avif'], ['svg', 'image/svg+xml'],
  ['bmp', 'image/bmp'],
]);

// 预览和导出都使用笔记的路径解析相对地址；只在预览时创建临时 blob URL。
export async function readLocalImage(documentPath: string, src: string) {
  if (!documentPath) throw new Error('请先保存笔记，以便定位相对路径的图片');
  const relative = decodeURIComponent(src.split(/[?#]/, 1)[0]);
  const mime = mimeTypes.get(/\.([a-z]+)$/i.exec(relative)?.[1].toLowerCase() ?? '');
  if (!mime || /^[\\/]/.test(relative) || relative.includes(':') || relative.includes('\0')) {
    throw new Error('无效的图片路径');
  }
  const file = await resolve(await dirname(documentPath), relative);
  // 读取仍受 Tauri 文件选择器授权范围限制，不向 WebView 暴露文件系统路径。
  return { data: await readFile(file), mime };
}

async function loadImage(documentPath: string, src: string) {
  const { data, mime } = await readLocalImage(documentPath, src);
  return URL.createObjectURL(new Blob([new Uint8Array(data)], { type: mime }));
}

export function createImageCache() {
  const cache = new Map<string, Promise<string>>();
  const bindings = new Map<HTMLImageElement, { key: string; clear: () => void }>();

  function release(key: string) {
    void cache.get(key)?.then(url => URL.revokeObjectURL(url), () => {});
    cache.delete(key);
  }

  function refresh(container: HTMLElement, path?: string, scope?: string) {
    const visible = new Set(container.querySelectorAll<HTMLImageElement>('img[data-local-image]'));
    for (const [img, binding] of bindings) {
      if (!visible.has(img)) binding.clear();
    }
    const used = new Set<string>();
    for (const img of visible) {
      const src = img.dataset.localImage!;
      const key = JSON.stringify([scope, path, src]);
      used.add(key);
      const previous = bindings.get(img);
      if (previous?.key === key) continue;
      previous?.clear();

      // 同一节点可在请求期间改址，旧请求也可能仍被其他节点共享。
      const title = img.getAttribute('title');
      let assigned: string | undefined;
      let error: string | undefined;
      const current = () => img.isConnected && img.dataset.localImage === src && bindings.get(img) === binding;
      const fail = (message: string) => {
        if (!current()) return;
        img.removeAttribute('src');
        img.dataset.imageError = 'true';
        error = message;
        img.title = message;
      };
      const binding = {
        key,
        clear() {
          bindings.delete(img);
          img.onerror = null;
          if (assigned && img.src === assigned) img.removeAttribute('src');
          delete img.dataset.imageError;
          if (error && img.title === error) {
            if (title === null) img.removeAttribute('title');
            else img.title = title;
          }
        },
      };
      bindings.set(img, binding);
      if (!path) {
        fail('保存文档后可预览相对路径的图片');
        continue;
      }
      // 失败也缓存至图片移出视口、文件地址或授权目录变化，避免每次输入重复读盘。
      const pending = cache.get(key) ?? loadImage(path, src);
      cache.set(key, pending);
      void pending.then(url => {
        if (!current()) return;
        img.onerror = () => fail('无法解码图片，请检查图片格式');
        assigned = url;
        img.src = url;
      }, () => fail('图片不存在或未授权，请检查图片路径'));
    }
    for (const key of cache.keys()) if (!used.has(key)) release(key);
  }

  function destroy() {
    for (const binding of bindings.values()) binding.clear();
    for (const key of cache.keys()) release(key);
  }
  return { refresh, destroy };
}
