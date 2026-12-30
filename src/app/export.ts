import { invoke } from '@tauri-apps/api/core';
import { join } from '@tauri-apps/api/path';
import { save } from '@tauri-apps/plugin-dialog';
import { showError } from '../dialog.ts';
import type { BrowserAdapter } from 'markdown-it-docu-press/export';
import { defaults, preferences, writingOverrides } from '../preferences.ts';
import { ensureStorageDirectory } from '../storage.ts';
import useFileStore from './stores/file.ts';
import type { ExportFormat } from './exportDocument.ts';

const formatNames = { pdf: 'PDF', html: 'HTML', docx: 'Word', png: 'PNG 长图' };

export function defaultName(name: string, format: ExportFormat) {
  return (name.replace(/\.(md|markdown)$/i, '').trim() || '未命名') + '.' + format;
}

function capture(format: 'pdf' | 'png'): BrowserAdapter['renderPDF'] {
  return async (html, { width, scale }) => {
    const bytes = await invoke<ArrayBuffer>('render_export', { html, format, width, scale });
    return new Uint8Array(bytes);
  };
}

// 与编辑器共用用户设置。未调整的排版由引擎确定，升级主题时无需同步默认值。
export function exportLayout() {
  const { pageWidth, tabSize } = preferences;
  const contentWidth = pageWidth || Math.min(4000, Math.max(480, Math.round(
    document.querySelector('.writing .cm-content')?.getBoundingClientRect().width || 960,
  )));
  return {
    ...writingOverrides(), contentWidth, width: contentWidth + 96, scale: 2,
    css: tabSize === defaults.tabSize ? '' : `.dp-markdown pre { tab-size: ${tabSize}; }`,
  };
}

export async function exportNote(format: ExportFormat, onStart?: () => void): Promise<string | null> {
  const files = useFileStore();
  if (files.busy || !files.text.trim()) return null;

  // 从当前编辑缓冲区截取快照。导出期间可以继续写作或切换笔记，不改变保存状态。
  const { text, fileName, imageBase } = files;
  const layout = exportLayout();
  const name = formatNames[format];
  try {
    const defaultPath = await join(await ensureStorageDirectory(), defaultName(fileName, format));
    const path = await save({
      title: '导出为 ' + name, defaultPath,
      filters: [{ name, extensions: [format] }],
    });
    if (!path) return null;
    if (!path.toLowerCase().endsWith('.' + format)) {
      throw new Error('导出 ' + name + ' 时请使用 .' + format + ' 扩展名。');
    }

    onStart?.();
    const [{ renderExport }, { createImageResolver }, captureStyle] = await Promise.all([
      import('./exportDocument.ts'), import('./exportImages.ts'),
      format === 'pdf' || format === 'png' ? import('./export.css?raw') : undefined,
    ]);
    const data = await renderExport(format, text, {
      ...layout, css: layout.css + (captureStyle?.default ?? ''),
      resolveImage: createImageResolver(imageBase),
      adapter: { renderPDF: capture('pdf'), renderPNG: capture('png') },
    });
    await invoke('write_export', data, { headers: { 'x-export-path': encodeURIComponent(path) } });
    return path;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const detail = reason.startsWith('Cannot embed image:')
      ? '有图片无法嵌入，请检查图片地址和访问权限。\n' + reason.slice('Cannot embed image:'.length).trim()
      : reason;
    await showError(name + ' 导出失败', detail);
    return null;
  }
}
