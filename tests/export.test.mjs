import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultName } from '../src/app/export.ts';
import { renderExport } from '../src/app/exportDocument.ts';

const source = [
  '---', 'title: 导出验证', '---', '# 标题', '', '::: tip 提示', '这是**最新修改**。', ':::',
  '', '[标题](#标题)', '', '![相对路径](assets/图.png)', '', '$E=mc^2$', '', '- [x] 核对任务',
  '', '<!-- pagebreak -->', '', '## 第二页', '', '~~~ts', 'const answer = 42;', '~~~',
].join('\n');
const options = {
  fontSize: 18, lineHeight: 2, contentWidth: 640, width: 736,
  resolveImage: src => {
    assert.equal(src, 'assets/%E5%9B%BE.png');
    return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR+YAAAAASUVORK5CYII=';
  },
};
const decode = bytes => new TextDecoder().decode(bytes);

test('沿用笔记名，保留文件名中间的点，草稿按所选格式命名', () => {
  assert.equal(defaultName('项目.计划.MARKDOWN', 'docx'), '项目.计划.docx');
  assert.equal(defaultName('周报.md', 'html'), '周报.html');
  assert.equal(defaultName('', 'png'), '未命名.png');
});

test('导出与正文共用插件、锚点、字体和资源，保留引擎的分页语义', async () => {
  const html = decode(await renderExport('html', source, options));
  assert.match(html, /<title>导出验证<\/title>/);
  assert.match(html, /class="dp-container"/);
  assert.match(html, /<strong>最新修改<\/strong>/);
  assert.match(html, /href="#dp-heading-标题"/);
  assert.match(html, /src="data:image\/png;base64,/);
  assert.doesNotMatch(html, /data-local-image|assets\/|<!-- pagebreak -->/);
  assert.match(html, /class="katex"/);
  assert.match(html, /type="checkbox"[^>]*checked/);
  assert.match(html, /class="hljs-keyword">const/);
  assert.match(html, /<h2[^>]*class="page-break"/);
  assert.match(html, /--dp-font-size: 18px/);
  assert.match(html, /--dp-line-height: 2/);
  assert.match(html, /max-width: 736px/);
});

test('PDF 与 PNG 将同一份独立 HTML 交给桌面排版，DOCX 直接生成二进制', async () => {
  const expected = decode(await renderExport('html', source, options));
  const capture = async (html, { width, scale, page }) => {
    assert.equal(html, expected);
    assert.equal(width, 736);
    assert.equal(scale, 2);
    assert.deepEqual(page, { width: 210, height: 297, margin: 18 });
    return Uint8Array.of(42);
  };
  for (const format of ['pdf', 'png']) {
    const data = await renderExport(format, source, {
      ...options, adapter: { [format === 'pdf' ? 'renderPDF' : 'renderPNG']: capture },
    });
    assert.deepEqual(data, Uint8Array.of(42));
  }
  const word = await renderExport('docx', source, options);
  assert.deepEqual([...word.slice(0, 4)], [80, 75, 3, 4]);
});

test('缺图时停止导出，不将缺损文件交给原生排版', async () => {
  let calls = 0;
  await assert.rejects(renderExport('pdf', '![图片](missing.png)', {
    adapter: { renderPDF() { calls++; } },
  }), /missing.png/);
  assert.equal(calls, 0);
});
