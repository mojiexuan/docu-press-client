import type { ExportOptions } from 'markdown-it-docu-press/export';
import { renderDocument } from 'markdown-it-docu-press/editor';
import { createExporter } from 'markdown-it-docu-press/export';
import { previewOptions } from './components/edit/render.ts';

export type ExportFormat = 'pdf' | 'html' | 'docx' | 'png';

// 预览和导出共用编辑器的锚点、容器、代码高亮与插件。导出模块通过
// transformTokens 标记分页符，不用单独解析一遍 Markdown。
const editorEngine: NonNullable<ExportOptions['engine']> = {
  async renderPage(source, page) {
    const { html } = renderDocument(source, {
      ...previewOptions,
      setup(md) {
        previewOptions.setup?.(md);
        md.core.ruler.push('export_markers', ({ tokens }) => page?.transformTokens?.(tokens));
      },
    });
    return { content: html, outline: '' };
  },
};

export async function renderExport(
  format: ExportFormat, source: string, options: Omit<ExportOptions, 'engine' | 'full'>,
) {
  const note = createExporter({ ...options, engine: editorEngine }).parse(source);
  switch (format) {
    case 'html': return new TextEncoder().encode(await note.toHTML());
    case 'pdf': return note.toPDF();
    case 'png': return note.toPNG();
    case 'docx': return note.toDOCX();
  }
}
