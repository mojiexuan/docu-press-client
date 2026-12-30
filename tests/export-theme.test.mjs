import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createExporter } from 'markdown-it-docu-press/export';
import { exportLayout } from '../src/app/export.ts';
import { renderExport } from '../src/app/exportDocument.ts';
import { defaults, preferences, writingFonts } from '../src/preferences.ts';

const source = '# 标题\n\n> 引用\n\n~~~ts\nconst value = 1;\n~~~';
const styles = html => html.match(/<style>([\s\S]*?)<\/style>/)[1];
const render = async layout => new TextDecoder().decode(await renderExport('html', source, layout));

test('默认 HTML 的整份样式与 npm 引擎一致，不附加第二套代码高亮或排版', async () => {
  const layout = exportLayout();
  const reference = await createExporter({ contentWidth: layout.contentWidth }).parse(source).toHTML();
  const html = await render(layout);
  assert.equal(styles(html), styles(reference));
  assert.match(html, /class="hljs-keyword">const/);
});

test('PDF 和长图仅补充静态布局，保留引擎主题与表头分页保护', async () => {
  const css = await readFile(new URL('../src/app/export.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /--dp-|\b(?:color|background|border|font|line-height)\b/);
  assert.match(css, /thead\s*\{[^}]*break-after: avoid/);
  assert.match(css, /white-space: pre-wrap/);
});

test('用户自定的字体、字号、行距、宽度和缩进随导出快照保留', async () => {
  let layout;
  try {
    Object.assign(preferences, { fontFamily: 'serif', fontSize: 19, lineHeight: 2, pageWidth: 640, tabSize: 4 });
    layout = exportLayout();
  } finally {
    Object.assign(preferences, defaults);
  }
  const css = styles(await render(layout));
  assert.ok(css.includes('--dp-font: ' + writingFonts.serif + ';'));
  assert.match(css, /--dp-font-size: 19px;/);
  assert.match(css, /--dp-line-height: 2;/);
  assert.match(css, /tab-size: 4;/);
  assert.match(css, /max-width: 736px;/);
  assert.equal(layout.width, 736);
});
