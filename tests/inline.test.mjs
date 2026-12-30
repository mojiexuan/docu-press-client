import assert from 'node:assert/strict';
import test from 'node:test';
import { EditorState } from '@codemirror/state';
import { history, undo } from '@codemirror/commands';
import { Decoration } from '@codemirror/view';
import { renderWriting } from '../src/app/components/edit/render.ts';
import { inlineDecorations } from '../src/app/components/edit/inline.ts';

function inspect(doc, anchor, blocked = []) {
  const state = EditorState.create({
    doc, selection: { anchor: anchor ?? 0 },
    extensions: [history()],
  });
  const ranges = inlineDecorations(state, anchor !== undefined, blocked, renderWriting(doc).marks);
  Decoration.set(ranges, true);
  const visible = ranges.filter(r => r.value.point && r.from < r.to)
    .sort((a, b) => b.from - a.from)
    .reduce((text, range) => text.slice(0, range.from) + text.slice(range.to), doc);
  const classes = ranges.map(r => r.value.spec.class).filter(Boolean).join(' ');
  return { visible, classes, ranges, state };
}

test('行内标记使用主题原生标签，链接保留受控点击行为', () => {
  const { ranges } = inspect('**粗体** *斜体* ~~删除~~ `代码` [链接](https://example.org)');
  const tags = ranges.map(r => r.value.spec).filter(s => s.tagName);
  assert.deepEqual(tags.map(s => s.tagName), ['strong', 'em', 's', 'code', 'a']);
  assert.equal(tags.at(-1).attributes['data-href'], 'https://example.org');
  assert.equal(tags.at(-1).attributes.href, undefined);
});

test('光标只展开当前行内格式的标记，文档始终保留 Markdown', () => {
  const text = '**重点** *斜体* ~~删除~~ `变量`';
  const result = inspect(text, 3);
  assert.equal(result.visible, '**重点** 斜体 删除 变量');
  assert.match(result.classes, /cm-md-bold/);
  assert.match(result.classes, /cm-md-code/);
  assert.equal(result.state.sliceDoc(), text);
  assert.equal(inspect(text, 6).visible, '重点 斜体 删除 变量');
  assert.equal(inspect(text).visible, '重点 斜体 删除 变量');
  assert.equal(inspect('***加粗斜体***').visible, '加粗斜体');
});

test('编辑链接时显示目的地，普通方括号和未闭合语法保持原文', () => {
  const text = '[**首页**](https://example.org "标题") [不完整] **';
  const result = inspect(text);
  assert.equal(result.visible, '首页 [不完整] **');
  assert.equal(result.ranges.find(r => r.value.spec.class === 'cm-md-link').value.spec.attributes['data-href'], 'https://example.org');
  assert.equal(inspect(text, 12).visible, '[首页](https://example.org "标题") [不完整] **');
  assert.equal(inspect('[目标][ref]\n\n[ref]: #代码示例').visible, '目标\n\n[ref]: #代码示例');
});

test('标题、引用、列表及分隔线就地排版，激活的行仍能编辑源码', () => {
  const text = '# 标题\n\n> 引用\n\n- 列表\n\n---';
  const result = inspect(text);
  assert.equal(result.visible, '标题\n\n引用\n\n 列表\n\n');
  assert.match(result.classes, /cm-md-h1/);
  assert.match(result.classes, /cm-md-rule/);
  assert.equal(inspect(text, 2).visible.split('\n')[0], '# 标题');
  assert.equal(inspect('标题\n---').visible, '标题\n');
  assert.equal(inspect('标题\n---', 1).visible, '标题\n---');
});

test('代码正文不按 Markdown 排版，停留在围栏内时可编辑语言名称', () => {
  const text = '```js\nconst v = "**原文**";\n```';
  assert.equal(inspect(text).visible, '\nconst v = "**原文**";\n');
  assert.equal(inspect(text, 11).visible, text);
  assert.equal(inspect('```js\n未闭合').visible, '\n未闭合');
});

test('跳过已经由渲染器处理的区域，保留同一行中其余样式', () => {
  const text = '---\ntitle: 中文\n---\n\n**左** $*x*$ **右**';
  const result = inspect(text, undefined, [
    { from: text.indexOf('$'), to: text.lastIndexOf('$') + 1 },
    { from: 0, to: text.indexOf('\n\n') },
  ]);
  assert.equal(result.visible, '---\ntitle: 中文\n---\n\n左 $*x*$ 右');
  assert.doesNotMatch(result.classes, /cm-md-h2|cm-md-rule|cm-md-italic/);
});

test('任务框更新原稿中的勾选字符，支持撤销', () => {
  const { ranges, state } = inspect('- [ ] 待办');
  const widget = ranges.find(range => range.value.spec.widget).value.spec.widget;
  const view = {
    state,
    dom: { ownerDocument: { createElement: () => ({ setAttribute() {} }) } },
    dispatch(spec) { view.state = spec.state ?? view.state.update(spec).state; },
  };
  const checkbox = widget.toDOM(view);
  checkbox.checked = true;
  checkbox.onchange();
  assert.equal(view.state.sliceDoc(), '- [x] 待办');
  undo(view);
  assert.equal(view.state.sliceDoc(), '- [ ] 待办');
});

test('嵌套引用中的代码围栏只隐藏一次，裸链接保留全文，转义标记不着色', () => {
  const code = inspect('> ~~~js\n> const a = 2;\n> ~~~');
  assert.equal(code.visible, '\nconst a = 2;\n');
  assert.match(code.classes, /hljs-keyword/);
  const doc = '📚 \\*文字\\* https://example.org 和 <a@example.org>';
  const { visible, classes } = inspect(doc);
  assert.equal(visible, doc.replace('<a@example.org>', 'a@example.org'));
  assert.doesNotMatch(classes, /cm-md-italic/);
  assert.equal(classes.match(/cm-md-link/g).length, 2);
});
