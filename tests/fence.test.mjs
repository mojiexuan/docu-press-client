import assert from 'node:assert/strict';
import test from 'node:test';
import { EditorState } from '@codemirror/state';
import { history, undo } from '@codemirror/commands';
import { completeFence } from '../src/app/components/edit/fence.ts';

function editor(doc, anchor = doc.length, head = anchor, readOnly = false) {
  const view = {
    state: EditorState.create({
      doc,
      selection: { anchor, head },
      extensions: [history(), EditorState.readOnly.of(readOnly)],
    }),
    dispatch(spec) { view.state = spec.state ?? view.state.update(spec).state; },
  };
  return view;
}

test('按 Enter 补全代码围栏，保留缩进与围栏长度，光标在中间且可单步撤销', () => {
  for (const [input, indent, marks] of [['```js', '', '```'], ['  ~~~~ ts', '  ', '~~~~']]) {
    const view = editor(input);
    assert.equal(completeFence(view), true);
    assert.equal(view.state.sliceDoc(), input + '\n' + indent + '\n' + indent + marks);
    assert.equal(view.state.selection.main.head, view.state.doc.line(2).to);
    assert.ok(undo(view));
    assert.equal(view.state.sliceDoc(), input);
  }
});

test('已闭合围栏、代码内部、非行末、选区和只读状态都不拦截换行', () => {
  for (const view of [
    editor('```js\nx\n```', 5), editor('~~~\nx\n~~~'), editor('~~~\n```js'),
    editor('    ```js'), editor('```js', 3), editor('```js', 2, 5), editor('~~~', 3, 3, true),
  ]) {
    const initial = view.state;
    assert.equal(completeFence(view), false);
    assert.equal(view.state, initial);
  }
});

test('公式与带标题容器自动闭合，光标留在缩进后的空行，单步可撤销', () => {
  for (const [input, closing] of [
    ['$$', '$$'], ['::: tip', ':::'], ['::: info 说明', ':::'], ['::: warning 注意', ':::'],
    ['::: danger', ':::'], [':::: details 展开', '::::'],
  ]) {
    const view = editor('  ' + input);
    assert.ok(completeFence(view));
    assert.equal(view.state.sliceDoc(), '  ' + input + '\n  \n  ' + closing);
    assert.equal(view.state.selection.main.head, view.state.doc.line(2).to);
    assert.ok(undo(view));
    assert.equal(view.state.sliceDoc(), '  ' + input);
  }
});

test('已有闭合标记、公式内容、代码内部和非起始标记保留普通回车', () => {
  for (const view of [
    editor('$$\nx\n$$', 2), editor('$$\nx\n$$'), editor('$$x\n$$'), editor('$$\nx$$', 2),
    editor('::: tip\n内容\n:::', 7), editor('::: tip\n::: details\n:::\n:::', 7),
    editor('::: tip\n:::'), editor('::: invalid'), editor('::: tips'), editor(':::'),
    editor('~~~md\n$$'), editor('```\n::: warning 说明'), editor('$$\n::: tip'),
    editor('    $$'), editor('文字 $$'), editor('$$ ', 2), editor('$$x$$'),
  ]) {
    const initial = view.state;
    assert.equal(completeFence(view), false, initial.sliceDoc());
    assert.equal(view.state, initial);
  }
});

test('跳过代码示例和已配对的公式，允许在后文新建独立公式', () => {
  for (const doc of ['~~~\n$$\n~~~\n$$', '$$x$$\n$$', '$$\nx\n$$\n$$']) {
    const view = editor(doc);
    assert.ok(completeFence(view));
    assert.equal(view.state.sliceDoc(), doc + '\n\n$$');
  }
});

test('按引擎的容器嵌套层次和前置元数据偏移判断实际起始行', () => {
  const prefix = '---\ntitle: 笔记📚\n---\n';
  for (const [source, marks] of [
    ['::: tip\n~~~js', '~~~'],
    ['::: tip\n:::: details 更多', '::::'],
    ['::: tip\n$$', '$$'],
  ]) {
    const view = editor(prefix + source);
    assert.ok(completeFence(view));
    assert.equal(view.state.sliceDoc(), prefix + source + '\n\n' + marks);
  }
  for (const [source, first] of [
    ['::: tip\n~~~\n:::\n~~~\n:::', '::: tip'],
    ['::: tip\n:::: details\n::::', '::: tip\n:::: details'],
    ['@apiStart\n$$\n@apiEnd', '@apiStart\n$$'],
    ['`abc\n$$\ndef`', '`abc\n$$'],
  ]) {
    assert.equal(completeFence(editor(prefix + source, prefix.length + first.length)), false, source);
  }
});
