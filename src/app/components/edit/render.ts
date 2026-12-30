import type { Token } from 'markdown-it-docu-press';
import { renderDocument as document, renderWriting as writing, type EditorMark } from 'markdown-it-docu-press/editor';
import { optionsFor } from '../../markdownOptions.ts';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

const languages = { bash, css, javascript, json, python, rust, typescript, xml, yaml };
for (const [name, grammar] of Object.entries(languages)) hljs.registerLanguage(name, grammar);

function highlight(code: string, language: string) {
  // 返回空串时由引擎转义未知语言的源码，避免自动探测阻塞输入。
  return language && hljs.getLanguage(language) ? hljs.highlight(code, { language }).value : '';
}

export type { Heading, RenderBlock } from 'markdown-it-docu-press/editor';

export const previewOptions = optionsFor(highlight);
export const renderDocument = (source: string) => document(source, previewOptions);
export type WritingMark = EditorMark & { copyText?: string };

export function renderWriting(source: string) {
  // 复用本次解析的代码正文，保留空行和缩进，不从可视区域的 DOM 拼接代码。
  // 等引擎完成容器分组再读 tokens，容器内的代码由对应的 HTML 预览处理。
  let parsed: { tokens: Token[] } | undefined;
  const result = writing(source, {
    ...previewOptions,
    setup(md) {
      previewOptions.setup?.(md);
      md.core.ruler.push('editor_code_copy', state => { parsed = state; });
    },
  });
  const blocks = parsed?.tokens.filter(t => t.map && (t.type === 'fence' || t.type === 'code_block'));
  let index = 0;
  const marks: WritingMark[] = result.marks;
  for (const mark of marks) {
    if (mark.kind !== 'fence' && mark.kind !== 'indented') continue;
    const token = blocks?.[index++];
    if (token?.type === (mark.kind === 'fence' ? 'fence' : 'code_block')) mark.copyText = token.content;
  }
  return { ...result, marks };
}
