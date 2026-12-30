import assert from 'node:assert/strict';
import test from 'node:test';
import { renderDocument } from '../src/app/components/edit/render.ts';

test('标题包含行内格式、嵌套容器和重复项时，目录和锚点指向原文行号', () => {
  const source = [
    '---', 'title: 页首元数据', '---', '# **开发** 指南', '',
    '::: tip 入门', '## 开发 指南', ':::', '', '[跳转](#开发-指南-1)',
  ].join('\r\n');
  const { html, headings } = renderDocument(source);
  assert.deepEqual(headings, [
    { id: 'dp-heading-开发-指南', text: '开发 指南', line: 4, level: 1 },
    { id: 'dp-heading-开发-指南-1', text: '开发 指南', line: 7, level: 2 },
  ]);
  assert.doesNotMatch(html, /页首元数据/);
  assert.match(html, /class="dp-container" data-type="tip"/);
  assert.match(html, /<p data-line="10"><a href="#dp-heading-开发-指南-1">/);
  assert.match(html, /id="dp-heading-开发-指南-1"/);
  const duplicates = renderDocument('# X\n# X-1\n# X\n# X').headings;
  assert.equal(new Set(duplicates.map(h => h.id)).size, 4);
});

test('中部修改、撤销及清空文档时，预览内容和引用随全文更新', () => {
  const source = '# 标题\n\n[示例][link]\n\n[link]: https://example.org\n\n## 第二节';
  const original = renderDocument(source);
  const changed = renderDocument(source.replace('example.org', 'example.com'));
  assert.match(changed.html, /href="https:\/\/example.com"/);
  assert.doesNotMatch(changed.html, /example.org/);
  assert.deepEqual(renderDocument(source), original);
  assert.deepEqual(renderDocument(''), { html: '', headings: [] });
  assert.match(renderDocument('---\ntitle: [\n---\n# 正文').html, /正文<\/h1>/);
});

test('实时预览支持任务列表、公式、代码高亮和接口文档', () => {
  const { html } = renderDocument([
    '- [x] 已完成', '', '$x^2$', '', '```ts', 'const answer = 42;', '```', '',
    '@apiStart', '@apiMethod POST', '@apiPath /docs', '@apiEnd',
  ].join('\n'));
  assert.match(html, /type="checkbox"[^>]*checked="checked"[^>]*disabled="disabled"/);
  assert.match(html, /class="katex"/);
  assert.match(html, /class="hljs-keyword">const/);
  assert.match(html, /class="apidoc apidoc-post"/);
});

test('原始 HTML、危险链接、未知代码块和自定义容器不注入可执行标签', () => {
  const { html } = renderDocument([
    '<script>bad()</script>', '', '[危险](javascript:bad)', '',
    '::: danger <svg onload=bad()>', '正文', ':::', '',
    '```unknown', '<img src=x onerror=bad()>', '```', '',
    '@apiStart', '@apiName <iframe src=x>', '@apiEnd',
  ].join('\n'));
  assert.doesNotMatch(html, /<(?:script|svg|img|iframe)\b|href="javascript:/i);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;img src=x onerror=bad\(\)&gt;/);
});

test('相对图片由客户端读取，禁止使用本机绝对路径，网络和内嵌图片仍可显示', () => {
  const { html } = renderDocument('![图](../img/文档%20图.png "原图")');
  assert.match(html, /data-local-image="\.\.\/img\/%E6%96%87%E6%A1%A3%20%E5%9B%BE.png"/);
  assert.match(html, /alt="图" title="原图"/);
  assert.doesNotMatch(html, / src=/);
  for (const url of ['D:/docs/x.png', 'file:///D:/x.png', '/x.png', '%2Fx.png', '//host/x.png', 'asset://host/x.png']) {
    assert.doesNotMatch(renderDocument('![x](' + url + ')').html, / src=|data-local-image=/);
  }
  for (const url of ['https://example.org/x.png', 'http://example.org/x.png', 'data:image/png;base64,AA==']) {
    assert.ok(renderDocument('![x](' + url + ')').html.includes('src="' + url + '"'));
  }
});
