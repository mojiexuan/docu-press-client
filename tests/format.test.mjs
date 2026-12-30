import assert from 'node:assert/strict';
import test from 'node:test';
import { history, redo, undo } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { renderWriting } from 'markdown-it-docu-press/editor';
import { formatCommands } from '../src/app/components/edit/format.ts';
import { layoutField, setPreview } from '../src/app/components/edit/model.ts';

function editor(doc, anchor = 0, head = doc.length, extensions = []) {
  let state = EditorState.create({ doc, selection: { anchor, head }, extensions: [history(), ...extensions] });
  return {
    get state() { return state; },
    get text() { return state.doc.toString(); },
    get selected() {
      const { from, to } = state.selection.main;
      return state.doc.sliceString(from, to);
    },
    dispatch(spec) { state = spec.state ?? state.update(spec).state; },
    run(name) { return formatCommands[name](this); },
  };
}

test('格式命令保留正文选区，支持切换、撤销和重做', () => {
  const view = editor('文档内容', 0, 2);
  view.run('bold');
  assert.equal(view.text, '**文档**内容');
  assert.equal(view.selected, '文档');
  view.run('italic');
  assert.equal(view.text, '***文档***内容');
  view.run('italic');
  assert.equal(view.text, '**文档**内容');
  view.run('bold');
  assert.equal(view.text, '文档内容');
  undo(view);
  assert.equal(view.text, '**文档**内容');
  redo(view);
  assert.equal(view.text, '文档内容');
});

test('空选区插入并选中占位内容，已有文本优先选中链接地址', () => {
  const empty = editor('');
  empty.run('strike');
  assert.equal(empty.text, '~~删除线~~');
  assert.equal(empty.selected, '删除线');
  const link = editor('文档');
  link.run('link');
  assert.equal(link.text, '[文档](https://)');
  assert.equal(link.selected, 'https://');
  link.run('link');
  assert.equal(link.text, '文档');
  const image = editor('');
  image.run('image');
  assert.equal(image.text, '![图片描述](https://)');
  assert.equal(image.selected, 'https://');
  const caption = editor('学校');
  caption.run('image');
  assert.equal(caption.text, '![学校](https://)');
  assert.equal(caption.selected, 'https://');
  image.run('image');
  assert.equal(image.text, '图片描述');
});

test('选中链接或图片的标题、嵌套地址时只去掉目标标记，保留原始标签', () => {
  for (const [name, label, address, target] of [
    ['link', '**文字** [注]', 'https://example.org/a(b(c))', '标题'],
    ['image', '图\\] [注] 🙂', 'assets/a(b).png', 'a(b)'],
  ]) {
    const prefix = '前一行\n[其他](url) ';
    const source = prefix + (name === 'image' ? '!' : '') + '[' + label + '](' + address + ' "标题") 尾';
    const at = source.indexOf(target);
    const view = editor(source, at, at + target.length);
    assert.ok(view.run(name));
    assert.equal(view.text, prefix + label + ' 尾');
    assert.equal(view.selected, label);
    assert.ok(undo(view));
    assert.equal(view.text, source);
    assert.equal(view.selected, target);
  }
});

test('行内代码和围栏中的链接与图片示例不参与格式切换', () => {
  for (const name of ['link', 'image']) {
    const literal = (name === 'image' ? '!' : '') + '[示例](url)';
    const inline = '`' + literal + '`';
    const view = editor(inline, inline.indexOf('示例'), inline.indexOf('示例') + 2);
    assert.equal(view.run(name), false);
    assert.equal(view.text, inline);
    const block = '```md\n' + literal + '\n```';
    const code = editor(block, block.indexOf('url'), block.indexOf('url') + 3, [layoutField]);
    code.dispatch({ effects: setPreview.of(renderWriting(block)) });
    assert.equal(code.run(name), false);
    assert.equal(code.text, block);
  }
});

test('参考式链接使用排版结果，移除链接保留引用定义', () => {
  const source = '[**说明**][ref]\n\n[ref]: https://example.org';
  const view = editor(source, 3, 5, [layoutField]);
  view.dispatch({ effects: setPreview.of(renderWriting(source)) });
  assert.ok(view.run('link'));
  assert.equal(view.selected, '**说明**');
  assert.equal(view.text, '**说明**\n\n[ref]: https://example.org');
});

test('标题逐级切换，列表处理多行并跳过末端空选区', () => {
  const heading = editor('标题', 1, 1);
  for (const text of ['# 标题', '## 标题', '### 标题', '标题']) {
    heading.run('heading');
    assert.equal(heading.text, text);
  }
  const view = editor('甲\n乙\n丙', 0, 4);
  view.run('ordered');
  assert.equal(view.text, '1. 甲\n2. 乙\n丙');
  view.run('task');
  assert.equal(view.text, '- [ ] 甲\n- [ ] 乙\n丙');
  view.run('task');
  assert.equal(view.text, '甲\n乙\n丙');
});

test('DocuPress 提示容器与代码块可切换，围栏避开正文反引号', () => {
  const note = editor('内容');
  note.run('tip');
  assert.equal(note.text, '::: tip\n内容\n:::');
  assert.equal(note.selected, '内容');
  note.run('tip');
  assert.equal(note.text, '内容');
  const code = editor('a\n```\nb');
  code.run('codeBlock');
  assert.equal(code.text, '````\na\n```\nb\n````');
  code.run('codeBlock');
  assert.equal(code.text, 'a\n```\nb');
  const inline = editor('a`b');
  inline.run('inlineCode');
  assert.equal(inline.text, '``a`b``');
  inline.run('inlineCode');
  assert.equal(inline.text, 'a`b');
});

test('表格转义单元格中的竖线，分隔线保留所在行的内容', () => {
  const table = editor('甲|乙');
  table.run('table');
  assert.equal(table.selected, '甲\\|乙');
  assert.match(table.text, /\| --- \| --- \|/);
  const rule = editor('原文', 1, 1);
  rule.run('rule');
  assert.equal(rule.text, '原文\n\n---\n\n');
});

test('只读文档不允许修改，CRLF 文档的换行格式保持不变', () => {
  const locked = editor('只读', 0, 2, [EditorState.readOnly.of(true)]);
  assert.equal(locked.run('bold'), false);
  assert.equal(locked.text, '只读');
  const view = editor('内容', 0, 2, [EditorState.lineSeparator.of('\r\n')]);
  view.run('tip');
  assert.equal(view.state.sliceDoc(), '::: tip\r\n内容\r\n:::');
});

test('行内公式与公式块包裹选区，空选区选中占位符，支持单步撤销和重做', () => {
  for (const [action, marker] of [['inlineMath', '$'], ['mathBlock', '$$\n']]) {
    for (const original of ['', 'E=mc^2']) {
      const view = editor(original);
      view.run(action);
      const content = original || 'x^2';
      const result = marker + content + (action === 'mathBlock' ? '\n$$' : '$');
      assert.equal(view.text, result);
      assert.equal(view.selected, content);
      assert.ok(undo(view));
      assert.equal(view.text, original);
      assert.ok(redo(view));
      assert.equal(view.text, result);
      const toggle = editor(original);
      toggle.run(action);
      toggle.run(action);
      assert.equal(toggle.text, content);
    }
  }
  const middle = editor('甲x乙', 1, 2);
  middle.run('mathBlock');
  assert.equal(middle.text, '甲\n$$\nx\n$$\n乙');
  assert.equal(middle.selected, 'x');
});
