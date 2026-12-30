import type { ImageResource } from 'markdown-it-docu-press/export';
import { readLocalImage } from './components/edit/preview.ts';
import { rasterizeImage } from './stores/assets.ts';

// 只读取允许跨域使用的网络图片。沿用 WebView 的 img-src 权限，不放宽 connect-src。
async function remoteImage(src: string) {
  const url = new URL(src);
  if (url.username || url.password) throw new Error('不支持含登录信息的图片地址');
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.referrerPolicy = 'no-referrer';
  const timer = setTimeout(() => image.removeAttribute('src'), 15_000);
  try {
    image.src = url.href;
    await image.decode();
  } catch {
    throw new Error('网络图片无法读取或不允许跨域导出，请先将图片保存到笔记目录');
  } finally {
    clearTimeout(timer);
  }
  const blob = await rasterizeImage(image);
  return { data: new Uint8Array(await blob.arrayBuffer()), mime: 'image/png' };
}

// 导出过程中可以切换笔记，所有资源始终相对于启动导出时的文档解析。
export function createImageResolver(filePath: string) {
  return async (src: string): Promise<ImageResource> => {
    if (/^https?:\/\//i.test(src)) return remoteImage(src);
    return readLocalImage(filePath, src);
  };
}
