import assert from 'node:assert/strict';
import test from 'node:test';
import { history, undo, redo } from '@codemirror/commands';
import { Compartment, EditorState } from '@codemirror/state';
import { moveCell, tableAt } from '../src/app/components/edit/table.ts';
import { editPrefix, setHeading } from '../src/app/components/edit/format.ts';
import { renderWriting } from '../src/app/components/edit/render.ts';
import { setPreview } from '../src/app/components/edit/model.ts';
import { plainSource, setFocus, writing, writingField } from '../src/app/components/edit/writing.ts';
import { CodeCopy } from '../src/app/components/edit/code-copy.ts';

function editor(doc) {
  const mode = new Compartment();
  let state = EditorState.create({
    doc, extensions: [history(), mode.of([]), writing],
  });
  const view = {
    get state() { return state; },
    dispatch(spec) { state = spec.state ?? state.update(spec).state; },
    source(value) { this.dispatch({ effects: mode.reconfigure(value ? plainSource.of(true) : []) }); },
    refresh() { this.dispatch({ effects: setPreview.of(renderWriting(state.sliceDoc())) }); },
    previews() {
      const items = [];
      state.field(writingField).decorations.between(0, state.doc.length, (from, to, decoration) => {
        if (from === to && decoration.spec.block && decoration.spec.widget) {
          items.push({ position: from, ...decoration.spec.widget.block });
        }
      });
      return items;
    },
    rendered() {
      const text = [];
      state.field(writingField).decorations.between(0, state.doc.length, (from, to, decoration) => {
        if (from !== to && decoration.spec.widget) text.push(state.sliceDoc(from, to));
      });
      return text;
    },
  };
  view.refresh();
  return view;
}

function copyTargets(view) {
  const result = [];
  view.state.field(writingField).decorations.between(0, view.state.doc.length, (from, to, decoration) => {
    const widget = decoration.spec.widget;
    if (widget instanceof CodeCopy) result.push(widget.text);
  });
  return result;
}

test('复制使用引擎代码正文，移除围栏、引用、列表和缩进前缀，保留正文缩进及空行', () => {
  const doc = [
    '---', 'title: example', '---', '',
    '> ~~~js', '> if (a < b) {', '>   next();', '> }', '>', '> ~~~', '',
    '    缩进代码', '      第二行', '',
    '- ~~~', '  列表', '  ~~~',
  ].join('\n');
  const view = editor(doc);
  assert.deepEqual(copyTargets(view), ['if (a < b) {\n  next();\n}\n\n', '缩进代码\n  第二行\n', '列表\n']);
  assert.equal(view.state.field(writingField).wrappers.size, 3);
  view.source(true);
  assert.deepEqual(copyTargets(view), []);
  view.source(false);
  assert.equal(copyTargets(view).length, 3);
  assert.equal(view.state.sliceDoc(), doc);
});

test('容器预览独立管理复制按钮，不会错用后续代码或混入空围栏', () => {
  const doc = '::: tip\n~~~js\ninside()\n~~~\n:::\n\n~~~\n~~~\n\n~~~\noutside()\n~~~';
  const view = editor(doc);
  assert.deepEqual(copyTargets(view), ['outside()\n']);
  view.dispatch({ selection: { anchor: doc.indexOf('inside') }, effects: setFocus.of(true) });
  assert.match(view.previews()[0].html, /inside/);
  assert.deepEqual(copyTargets(view), ['outside()\n']);
});

test('修改代码后立即失效旧复制内容，预览更新后取最新正文，撤销后恢复', () => {
  const view = editor('~~~ts\nfirst()\n~~~\n\n~~~\nsecond()\n~~~');
  view.dispatch({ changes: { from: 6, to: 11, insert: 'updated' } });
  assert.deepEqual(copyTargets(view), ['second()\n']);
  view.refresh();
  assert.deepEqual(copyTargets(view), ['updated()\n', 'second()\n']);
  assert.ok(undo(view));
  view.refresh();
  assert.deepEqual(copyTargets(view), ['first()\n', 'second()\n']);
});

test('未闭合长代码块也提供完整正文，包含视口外的内容', () => {
  const code = Array.from({ length: 1500 }, (_, n) => 'line_' + n).join('\n');
  const view = editor('~~~\n' + code);
  assert.deepEqual(copyTargets(view), [code]);
});

test('光标只展开所在的公式或表格，失焦后恢复排版', () => {
  const table = '| 甲 | 乙 |\n| --- | --- |\n| 1 | 2 |';
  const doc = '计算 $x$ 的值。\n\n' + table;
  const view = editor(doc);
  assert.deepEqual(view.rendered(), ['$x$', table]);
  view.dispatch({ selection: { anchor: doc.indexOf('x') }, effects: setFocus.of(true) });
  assert.deepEqual(view.rendered(), [table]);
  assert.equal(view.previews()[0].kind, 'math');
  view.dispatch({ selection: { anchor: doc.indexOf('2') } });
  assert.deepEqual(view.rendered(), ['$x$']);
  assert.deepEqual(view.previews(), []);
  view.dispatch({ effects: setFocus.of(false) });
  assert.deepEqual(view.rendered(), ['$x$', table]);
  assert.equal(view.state.sliceDoc(), doc);
});

test('等待新一版渲染时，未改动的块跟随文字平移，已编辑的块不显示旧内容', () => {
  const doc = '段落\n\n![图](a.png)\n\n计算 $x$';
  const view = editor(doc);
  view.dispatch({ changes: { from: 0, insert: '新行\n' } });
  assert.deepEqual(view.rendered(), ['![图](a.png)', '$x$']);
  const pos = view.state.sliceDoc().indexOf('a.png');
  view.dispatch({ changes: { from: pos, to: pos + 1, insert: 'b' } });
  assert.deepEqual(view.rendered(), ['$x$']);
  view.dispatch({ effects: setPreview.of(renderWriting(view.state.sliceDoc())) });
  assert.deepEqual(view.rendered(), ['![图](b.png)', '$x$']);
});

test('更改标题、切换源码和写作模式后保留选区与撤销记录', () => {
  const doc = '标题\n\n正文 **内容**';
  const view = editor(doc);
  view.dispatch({ selection: { anchor: 0, head: 2 } });
  setHeading(view, 2);
  assert.equal(view.state.sliceDoc(), '## ' + doc);
  const selection = view.state.selection;
  assert.equal(view.state.sliceDoc(selection.main.from, selection.main.to), '标题');
  view.source(true);
  assert.equal(view.state.field(writingField).decorations.size, 0);
  assert.ok(view.state.selection.eq(selection));
  assert.ok(undo(view));
  assert.equal(view.state.sliceDoc(), doc);
  view.source(false);
  assert.ok(view.state.field(writingField).decorations.size > 0);
  assert.ok(redo(view));
  assert.equal(view.state.sliceDoc(), '## ' + doc);
  setHeading(view, 0);
  assert.equal(view.state.sliceDoc(), doc);
});

test('普通表格保持网格排版，Tab 跳过分隔行，末格可新增一行并撤销', () => {
  const table = '| 姓名 | 成绩 |\n| --- | ---: |\n| 甲\\|乙 | 8 |';
  const doc = table + '\n\n后文';
  const view = editor(doc);
  view.dispatch({ selection: { anchor: doc.indexOf('成绩') }, effects: setFocus.of(true) });
  assert.equal(view.state.field(writingField).cells.size, 4);
  const selected = () => {
    const { from, to } = view.state.selection.main;
    return view.state.sliceDoc(from, to);
  };
  assert.ok(moveCell(view, false));
  assert.equal(selected(), '甲\\|乙');
  assert.ok(moveCell(view, true));
  assert.equal(selected(), '成绩');
  moveCell(view, false);
  moveCell(view, false);
  assert.equal(selected(), '8');
  moveCell(view, false);
  assert.equal(view.state.field(writingField).cells.size, 6);
  assert.equal(view.state.sliceDoc(), table + '\n|  |  |\n\n后文');
  assert.ok(undo(view));
  assert.equal(view.state.sliceDoc(), doc);
  view.source(true);
  assert.equal(view.state.field(writingField).cells, undefined);
});

test('表格可省略两侧竖线，空白单元格可输入，未对齐的行保留原文', () => {
  const view = editor('甲 | 乙\n--- | ---\n姓名 | 成绩');
  view.dispatch({ selection: { anchor: 0 }, effects: setFocus.of(true) });
  assert.equal(view.state.field(writingField).cells.size, 4);
  const row = tableAt(view.state, 0).rows[1];
  assert.equal(row.cells[1].anchor, view.state.sliceDoc().indexOf('成绩'));
  const blank = editor('| 甲 | 乙 |\n| --- | --- |\n|   |  |');
  const { anchor } = tableAt(blank.state, 0).rows[1].cells[0];
  blank.dispatch({ selection: { anchor }, effects: setFocus.of(true) });
  blank.dispatch(blank.state.replaceSelection('新内容'));
  assert.match(blank.state.sliceDoc(), /新内容/);
  assert.ok(moveCell(blank, false));
  assert.equal(blank.state.field(writingField).cells.size, 4);
  const partial = editor('| 甲 | 乙 |\n| --- | --- |\n| 少一格 |');
  assert.equal(tableAt(partial.state, 0), undefined);
  assert.equal(moveCell(partial, false), false);
});

test('编辑公式、图片和容器时在原文下方刷新，不移动选区，移开后只保留排版', () => {
  for (const [source, change, pattern] of [
    ['文字 $x$ 后文', '^3', /x\^3/],
    ['$$\n\\sqrt{2}\n$$', '+1', /sqrt\{2\}\+1/],
    ['正文 ![描述](a.png) 后文', '?b', /a\.png\?b/],
    ['![图](https://example.org/a.jpg)', '?v=2', /a\.jpg\?v=2/],
    ['::: tip 标题\n内容\n:::', ' **加粗**', /<strong>加粗<\/strong>/],
    ['::: details 详情\n内容\n:::', ' $x$', /katex/],
  ]) {
    const doc = source + '\n\n结束';
    const view = editor(doc);
    const block = view.state.field(writingField).blocks[0];
    view.dispatch({ selection: { anchor: block.editAt }, effects: setFocus.of(true) });
    assert.equal(view.previews().length, 1);
    assert.equal(view.previews()[0].position, source.length);
    assert.deepEqual(view.rendered(), []);
    view.dispatch(view.state.replaceSelection(change));
    const cursor = view.state.selection.main.head;
    assert.equal(view.previews()[0].html, block.html);
    view.refresh();
    assert.equal(view.previews()[0].position, source.length + change.length);
    assert.match(view.previews()[0].html, pattern);
    assert.equal(view.state.selection.main.head, cursor);
    view.source(true);
    assert.deepEqual(view.previews(), []);
    view.source(false);
    assert.match(view.previews()[0].html, pattern);
    assert.ok(undo(view));
    view.refresh();
    assert.equal(view.state.sliceDoc(), doc);
    assert.equal(view.previews()[0].html, block.html);
    view.dispatch({ selection: { anchor: doc.length } });
    assert.deepEqual(view.previews(), []);
    assert.deepEqual(view.rendered(), [doc.slice(block.from, block.to)]);
  }
});

test('连续输入时保留一份预览，错误公式可继续编辑，删除或取消语法后不留旧图', () => {
  const doc = '字 $x$ 和 $y$';
  const view = editor(doc);
  view.dispatch({ selection: { anchor: 4 }, effects: setFocus.of(true) });
  for (const part of ['+', '\\sqrt', '{']) {
    view.dispatch(view.state.replaceSelection(part));
    assert.equal(view.previews().length, 1);
  }
  view.refresh();
  assert.match(view.previews()[0].html, /katex-error/);
  view.dispatch(view.state.replaceSelection('2}'));
  view.refresh();
  assert.doesNotMatch(view.previews()[0].html, /katex-error/);
  assert.deepEqual(view.rendered(), ['$y$']);
  const { from, to } = view.previews()[0];
  view.dispatch({ changes: { from, to, insert: '取消' }, selection: { anchor: from + 1 } });
  view.refresh();
  assert.deepEqual(view.previews(), []);
  assert.deepEqual(view.rendered(), ['$y$']);
});

test('跨块选择不生成整页重复预览，失焦和切换源码清除输入中的临时结果', () => {
  const doc = '$a$ ![b](b.png) $c$';
  const view = editor(doc);
  view.dispatch({ selection: { anchor: 0, head: doc.length }, effects: setFocus.of(true) });
  assert.deepEqual(view.previews(), []);
  assert.deepEqual(view.rendered(), []);
  view.dispatch({ selection: { anchor: 1 } });
  assert.equal(view.previews().length, 1);
  assert.deepEqual(view.rendered(), ['![b](b.png)', '$c$']);
  view.dispatch(view.state.replaceSelection('2'));
  view.dispatch({ effects: setFocus.of(false) });
  assert.deepEqual(view.previews(), []);
  view.refresh();
  assert.deepEqual(view.rendered(), ['$2a$', '![b](b.png)', '$c$']);
  view.dispatch({ effects: setFocus.of(true) });
  view.dispatch(view.state.replaceSelection('3'));
  view.source(true);
  view.refresh();
  assert.deepEqual(view.previews(), []);
  view.source(false);
  assert.match(view.previews()[0].html, /23a/);
});

test('写作与源码共享引擎标记，修改正文时标题字号稳定，删除定界符时立即展开', () => {
  const doc = '# 标题 **加粗**\n\n~~~js\nconst num = 2;\n~~~';
  const view = editor(doc);
  function classes() {
    const { decorations, source } = view.state.field(writingField);
    const result = [];
    (source ?? decorations).between(0, view.state.doc.length, (_, __, d) => {
      if (d.spec.class) result.push(d.spec.class);
      if (source) assert.equal(d.point, false);
    });
    return result.join(' ');
  }
  assert.match(classes(), /cm-md-bold/);
  assert.match(classes(), /hljs-keyword/);
  view.dispatch({ changes: { from: doc.indexOf('粗'), insert: '新' } });
  assert.match(classes(), /cm-md-h1/);
  assert.match(classes(), /cm-md-bold/);
  view.refresh();
  view.source(true);
  assert.match(classes(), /md-source-heading/);
  assert.match(classes(), /md-source-bold/);
  assert.match(classes(), /hljs-keyword/);
  view.source(false);
  view.dispatch({ changes: { from: doc.indexOf('*'), to: doc.indexOf('*') + 2 } });
  assert.doesNotMatch(classes(), /cm-md-bold/);
  view.dispatch({ effects: setPreview.of({ marks: [], blocks: [], tables: [] }) });
  assert.equal(classes(), '');
});

test('回车根据引擎确认的标记续写引用、编号和任务，空项或退格退出，代码示例不受影响', () => {
  for (const [source, next, rest = ''] of [
    ['- 一项', '- '], ['> 内容', '> '], ['> - [x] 完成', '> - [ ] ', '> '],
    ['09) 事项', '10) '], ['- 父级\n  + 子级', '  + ', '  '],
  ]) {
    const view = editor(source);
    view.dispatch({ selection: { anchor: source.length } });
    assert.ok(editPrefix(view, false));
    assert.equal(view.state.sliceDoc(), source + '\n' + next);
    view.refresh();
    assert.ok(editPrefix(view, false));
    assert.equal(view.state.sliceDoc(), source + '\n' + rest);
    assert.ok(undo(view));
    assert.equal(view.state.sliceDoc(), source + '\n' + next);
  }
  const note = editor('1. 内容');
  note.dispatch({ selection: { anchor: 3 } });
  assert.ok(editPrefix(note, true));
  assert.equal(note.state.sliceDoc(), '内容');
  const code = editor('~~~md\n- 示例\n~~~');
  code.dispatch({ selection: { anchor: code.state.doc.line(2).to } });
  assert.equal(editPrefix(code, false), false);
});
