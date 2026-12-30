import { invoke } from '@tauri-apps/api/core';
import { dirname } from '@tauri-apps/api/path';
import { imageSources } from 'markdown-it-docu-press/editor';
import { markdownOptions } from '../markdownOptions.ts';

const formats = new Map([
  ['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp'],
  ['image/jpg', 'jpg'], ['image/pjpeg', 'jpg'], ['image/x-png', 'png'],
  ['image/gif', 'gif'], ['image/avif', 'avif'], ['image/bmp', 'bmp'],
  ['image/x-ms-bmp', 'bmp'], ['image/svg+xml', 'svg'],
]);

export function rasterizeImage(img: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法创建图片画布');
  context.drawImage(img, 0, 0);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('图片转换失败')), 'image/png');
  });
}

// BMP 和 SVG 统一光栅化为 PNG，其余格式保留原文件字节及动画帧。
async function toPng(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return await rasterizeImage(img);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function storeImages(documentPath: string, files: File[]) {
  const paths: string[] = [];
  for (const file of files) {
    let ext = formats.get(file.type) ?? file.name.split('.').pop()?.toLowerCase();
    if (ext === 'jpeg') ext = 'jpg';
    let data: Blob = file;
    if (ext === 'bmp' || ext === 'svg') {
      data = await toPng(file);
      ext = 'png';
    }
    if (!ext || !/^(png|jpg|gif|webp|avif)$/.test(ext)) throw new Error('不支持的图片格式');
    const name = 'image-' + crypto.randomUUID() + '.' + ext;
    await invoke('store_image', new Uint8Array(await data.arrayBuffer()), {
      headers: { 'x-document': encodeURIComponent(documentPath), 'x-image-name': name },
    });
    paths.push('assets/' + name);
  }
  return paths;
}

// 只复制 DocuPress 生成且仍被引用的图片。保留原资源，避免破坏原文档及其他笔记。
export async function copyImages(fromDocument: string, toDocument: string, ...documents: string[]) {
  if (!documents.some(doc => doc.includes('assets/')) || await dirname(fromDocument) === await dirname(toDocument)) return;
  const names = new Set<string>();
  const managed = /^(?:\.\/)?assets\/(image-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(?:png|jpg|gif|webp|avif))(?:[?#].*)?$/;
  for (const doc of documents) {
    for (const src of imageSources(doc, markdownOptions)) {
      const name = managed.exec(src)?.[1];
      if (name) names.add(name);
    }
  }
  if (names.size) await invoke('copy_image_assets', { fromDocument, toDocument, names: [...names] });
}
