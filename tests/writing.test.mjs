import assert from 'node:assert/strict';
import test from 'node:test';
import { renderWriting } from '../src/app/components/edit/render.ts';

// 竖线标记预期的光标位置，不计入实际文档长度。
function checkTargets(marked) {
  const { blocks } = renderWriting(marked.replaceAll('|', ''));
  assert.deepEqual(blocks.map(b => b.editAt), [...marked.matchAll(/\|/g)].map((m, i) => m.index - i));
  return blocks;
}

test('表格、公式、容器、接口和图片在原文中的范围互不重叠，保留标题行号', () => {
  const sections = [
    '| 项目 | 公式 |\n| --- | --- |\n| 面积 | $a^2$ |',
    '$$\nx^2 + y^2\n$$',
    '::: tip\n## 说明\n\n![图](a.png)\n:::',
    '@apiStart\n@apiMethod GET\n@apiPath /docs\n@apiEnd',
    '![插图](文档.png)',
  ];
  const source = '---\ntitle: 测试\n---\n# 目录\n\n' + sections.join('\n\n') + '\n';
  const { blocks, headings } = renderWriting(source);
  assert.deepEqual(headings.map(h => [h.text, h.line]), [['目录', 4], ['说明', 15]]);
  assert.deepEqual(blocks.map(b => source.slice(b.from, b.to)), sections);
  assert.ok(blocks.every(b => !b.inline));
  assert.deepEqual(blocks.map(b => b.kind), ['table', 'math', 'container', 'api', 'image']);
  assert.equal(blocks[0].editAt, undefined);
  assert.match(blocks[0].html, /<table[\s\S]+class="katex"/);
  assert.match(blocks[1].html, /katex-block/);
  assert.match(blocks[2].html, /dp-container/);
  assert.match(blocks[3].html, /apidoc-get/);
  assert.match(blocks[4].html, /data-local-image=/);
});

test('图片编辑位置落在目标地址或引用标识末尾，避开转义、标题和括号', () => {
  const sections = [
    '  ![😀\\]图](图(a).png| "标题")  ',
    '正文 ![图](<a b.png|> "说明") 和 ![图](a\\)b.png|)',
    '![空路径](|)',
    '![图][ref|]',
    '![ref|]',
    '![ref][|]',
    '[ref]: https://example.org/a.png',
  ];
  const blocks = checkTargets(sections.join('\n\n'));
  assert.ok(blocks.every(b => b.kind === 'image'));
  assert.deepEqual(blocks.map(b => b.inline), [false, true, true, false, false, false, false]);
});

test('行内、块级和重复公式定位到各自内容末尾，排除转义和代码', () => {
  const marked = [
    '😀 `$a$` \\$a$ $a|$ 和 $a|$',
    '$$x^2|$$   ',
    '$$\n  x^2 + y^2|  \n$$',
    '$$\n|\n$$',
  ].join('\n\n');
  const blocks = checkTargets(marked);
  assert.ok(blocks.every(b => b.kind === 'math'));
});

test('容器优先定位首段正文，只有嵌套容器时定位内层，接口跳过空行', () => {
  const marked = [
    '---\ntitle: 示例\n---',
    ':::: tip 标题\n\n第一段\n正文|\n\n::: warning\n内层\n:::\n::::',
    ':::: tip\n::: warning\n内层正文|\n:::\n::::',
    '::: warning\n|\n:::',
    '@apiStart\n\n@apiMethod GET|\n@apiPath /docs\n@apiEnd',
  ].join('\n\n');
  const blocks = checkTargets(marked);
  assert.deepEqual(blocks.map(b => b.kind), ['container', 'container', 'container', 'api']);
});

test('按 UTF-16 位置渲染行内公式和图片，不误匹配转义或代码里的同名文本', () => {
  const source = [
    '😀 `$x$` $x$ 和 $x$',
    '![一](a(b).png) 在行首',
    '',
    '> 文字',
    '> \\![二](abc.png) ![二](abc.png)',
    '',
    '- [ ] 计算 $1+2$',
    '',
    '~~~md', '$x$ ![二](abc.png)', '~~~',
  ].join('\n');
  const { blocks } = renderWriting(source);
  assert.ok(blocks.every(b => b.inline));
  assert.deepEqual(blocks.map(b => source.slice(b.from, b.to)), [
    '$x$', '$x$', '![一](a(b).png)', '![二](abc.png)', '$1+2$',
  ]);
  assert.equal(blocks[0].from, '😀 `$x$` '.length);
  assert.equal(blocks[3].to, source.indexOf('\n\n-'));
});

test('参考式图片随正文编辑更新，未闭合的块继续显示源码', () => {
  const source = '![图][ref]\n\n[ref]: https://example.org/p.png';
  assert.match(renderWriting(source).blocks[0].html, /example.org/);
  assert.match(renderWriting(source.replace('org', 'com')).blocks[0].html, /example.com/);
  for (const partial of ['', '普通文字', '@apiStart\n@apiMethod GET', '::: tip\n正文', '$$\nx']) {
    assert.deepEqual(renderWriting(partial).blocks, []);
  }
});

test('富文本输出保持转义，KaTeX 宏仅在当前文档内有效', () => {
  const source = '::: warning <script>bad()</script>\n![链接](javascript:alert(1))\n:::';
  assert.doesNotMatch(renderWriting(source).blocks[0].html, /<script|src="javascript:/);
  const expression = '$\\docupressmacro$';
  const before = renderWriting(expression).blocks[0].html;
  const combined = renderWriting('$\\gdef\\docupressmacro{q}$ 和 ' + expression);
  assert.notEqual(combined.blocks[1].html, before);
  assert.equal(renderWriting(expression).blocks[0].html, before);
});
