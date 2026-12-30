import type { MarkdownOptions } from 'markdown-it-docu-press';
import { apiDocPlugin } from 'markdown-it-docu-press/apidoc';
import { katex } from '@mdit/plugin-katex';
import { tasklist } from '@mdit/plugin-tasklist';

// 正文、摘要和编辑命令共用同一套语法。只有生成预览的 Worker 需要代码高亮。
export function optionsFor(highlight?: (code: string, language: string) => string): MarkdownOptions {
  return {
    markdown: { html: false, breaks: true, linkify: true, highlight },
    setup(md) {
      md.use(tasklist).use(katex, { trust: false, maxSize: 10 }).use(apiDocPlugin, { highlight });
    },
  };
}

export const markdownOptions = optionsFor();
