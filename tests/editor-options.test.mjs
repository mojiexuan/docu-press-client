import assert from 'node:assert/strict';
import test from 'node:test';
import { deleteBracketPair } from '@codemirror/autocomplete';
import { history, indentWithTab, undo } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { configureSource, sourceLayout } from '../src/app/components/edit/source.ts';
import { plainSource, writing } from '../src/app/components/edit/writing.ts';
import { defaults } from '../src/preferences.ts';

function editor(doc = '') {
  let state = EditorState.create({ doc, extensions: [history(), writing, sourceLayout(false, defaults)] });
  return {
    get state() { return state; },
    dispatch(spec) { state = spec.state ?? state.update(spec).state; },
    requestMeasure() {},
  };
}

test('切换源码与缩进设置后，Tab 显示宽度和实际缩进一致，保留选区与撤销历史', () => {
  const view = editor('正文');
  view.dispatch({ changes: { from: 2, insert: '修改' }, selection: { anchor: 2, head: 4 } });
  const selection = view.state.selection;
  const options = { ...defaults, tabSize: 4, lineNumbers: false };
  configureSource(view, true, options);
  assert.ok(view.state.facet(plainSource));
  assert.equal(view.state.tabSize, 4);
  assert.ok(view.state.selection.eq(selection));
  assert.ok(indentWithTab.run(view));
  assert.equal(view.state.sliceDoc(), '    正文修改');
  configureSource(view, false, defaults);
  assert.equal(view.state.facet(plainSource), false);
  assert.equal(view.state.tabSize, 2);
  assert.ok(undo(view));
  assert.equal(view.state.sliceDoc(), '正文修改');
  assert.ok(view.state.selection.eq(selection));
  assert.ok(undo(view));
  assert.equal(view.state.sliceDoc(), '正文');
});

test('两种编辑模式的括号补全和成对退格随设置一起开关', () => {
  const view = editor();
  const pair = () => {
    const { from, to } = view.state.selection.main;
    return view.state.facet(EditorView.inputHandler).some(handler => handler(view, from, to, '('));
  };
  const deletePair = () => view.state.facet(keymap).flat().some(binding => binding.run === deleteBracketPair);
  assert.ok(pair());
  assert.equal(view.state.sliceDoc(), '()');
  assert.ok(deletePair());
  for (const source of [false, true]) {
    configureSource(view, source, { ...defaults, autoPair: false });
    assert.equal(pair(), false);
    assert.equal(deletePair(), false);
    assert.equal(view.state.sliceDoc(), '()');
  }
  configureSource(view, true, defaults);
  assert.ok(pair());
  assert.ok(deletePair());
  assert.equal(view.state.sliceDoc(), '(())');
});
