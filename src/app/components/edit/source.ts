import { Compartment, EditorState, Prec, type Extension } from '@codemirror/state';
import {
  EditorView, drawSelection, highlightActiveLine, highlightActiveLineGutter,
  keymap, lineNumbers, type ViewUpdate,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import { bracketMatching, indentUnit } from '@codemirror/language';
import type { Preferences } from '../../../preferences';
import { moveCell } from './table.ts';
import { completeFence } from './fence.ts';
import { editPrefix, formatCommands } from './format.ts';
import { writing, plainSource } from './writing.ts';

const phrases = EditorState.phrases.of({
  Find: '查找', Replace: '替换', next: '下一个', previous: '上一个', all: '全部',
  'match case': '区分大小写', regexp: '正则表达式', 'by word': '全词匹配',
  replace: '替换', 'replace all': '全部替换', close: '关闭', 'Go to line': '跳转到行', go: '跳转',
});

const presentation = new Compartment();
const editing = new Compartment();
type EditorOptions = Pick<Preferences, 'tabSize' | 'autoPair' | 'lineNumbers'>;

function behavior(source: boolean, options: EditorOptions): Extension {
  return [
    EditorState.tabSize.of(options.tabSize), indentUnit.of(' '.repeat(options.tabSize)),
    options.autoPair ? [closeBrackets(), keymap.of(closeBracketsKeymap)] : [],
    source && options.lineNumbers ? [lineNumbers(), highlightActiveLineGutter()] : [],
  ];
}

function layout(source: boolean) {
  if (source) return [
    plainSource.of(true),
    bracketMatching(), highlightSelectionMatches(),
    EditorView.contentAttributes.of({ 'aria-label': 'Markdown 源码' }),
  ];
  return [
    EditorView.contentAttributes.of({ 'aria-label': 'Markdown 文档' }),
    Prec.high(keymap.of([
      { key: 'Enter', run: completeFence },
      { key: 'Tab', run: view => moveCell(view, false), shift: view => moveCell(view, true) },
    ])),
  ];
}

export function sourceLayout(source: boolean, options: EditorOptions): Extension {
  return [presentation.of(layout(source)), editing.of(behavior(source, options))];
}

export function configureSource(view: EditorView, source: boolean, options: EditorOptions) {
  const effects = [editing.reconfigure(behavior(source, options))];
  if (source !== view.state.facet(plainSource)) {
    effects.push(
      presentation.reconfigure(layout(source)),
      EditorView.scrollIntoView(view.state.selection.main.head, { y: 'nearest' }),
    );
  }
  view.dispatch({ effects });
  view.requestMeasure();
}

export function createSource(
  parent: HTMLElement, doc: string, source: boolean, update: (event: ViewUpdate) => void,
  imageInput: Extension, options: EditorOptions,
) {
  return new EditorView({
    parent,
    doc,
    extensions: [
      phrases, history(), drawSelection(), imageInput, sourceLayout(source, options),
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({ spellcheck: 'false' }),
      writing, highlightActiveLine(), search({ top: true }),
      keymap.of([
        { key: 'Mod-t', run: formatCommands.table },
        { key: 'Mod-Shift-k', run: formatCommands.codeBlock },
        { key: 'Mod-Shift-m', run: formatCommands.mathBlock },
        { key: 'Mod-Shift-i', run: formatCommands.image },
        { key: 'Mod-b', run: formatCommands.bold },
        { key: 'Mod-i', run: formatCommands.italic },
        { key: 'Mod-k', run: formatCommands.link },
        { key: 'Mod-Shift-x', run: formatCommands.strike },
        { key: 'Enter', run: view => editPrefix(view, false) },
        { key: 'Backspace', run: view => editPrefix(view, true) },
        ...searchKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab,
      ]),
      EditorView.updateListener.of(update),
    ],
  });
}
