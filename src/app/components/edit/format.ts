import { isolateHistory } from '@codemirror/commands';
import { EditorSelection, Text, type EditorState, type SelectionRange } from '@codemirror/state';
import type { Command, EditorView } from '@codemirror/view';
import { formatLines, formatSurround, headingPrefix, linkAt, prefixEdit } from 'markdown-it-docu-press/editor';
import { markdownOptions } from '../../markdownOptions.ts';
import { layoutField } from './model.ts';

function replace(from: number, to: number, text: string, start = 0, length = text.length) {
  return {
    changes: { from, to, insert: Text.of(text.split('\n')) },
    range: EditorSelection.range(from + start, from + start + length),
  };
}

type Format = (doc: Text, range: SelectionRange, state: EditorState) => ReturnType<typeof replace> | undefined;

// 一次格式操作只生成一个撤销步骤，不与前后输入合并。
function command(format: Format): Command {
  return view => {
    const { state } = view;
    if (state.readOnly) return false;
    const edit = state.changeByRange(range => format(state.doc, range, state) ?? { range });
    if (edit.changes.empty) return false;
    view.dispatch({
      ...edit,
      annotations: isolateHistory.of('full'),
      userEvent: 'input.format',
      scrollIntoView: true,
    });
    return true;
  };
}

function surround(marker: string, placeholder: string, block = false): Command {
  return command((doc, { from, to }) => {
    const first = doc.lineAt(from), last = doc.lineAt(to);
    // 块命令只需多取前后两行，识别包围选区的围栏。
    const start = block && first.number > 1 ? doc.line(first.number - 1).from : first.from;
    const end = block && last.number < doc.lines ? doc.line(last.number + 1).to : last.to;
    const result = formatSurround(doc.sliceString(start, end), from - start, to - start, marker, block);
    if (result.text !== undefined) return replace(start + result.from, start + result.to, result.text);
    const content = doc.sliceString(from, to) || placeholder;
    const before = (block && first.from < from ? '\n' : '') + result.left;
    const after = result.right + (block && last.to > to ? '\n' : '');
    return replace(from, to, before + content + after, before.length, content.length);
  });
}

function lines(kind: Parameters<typeof formatLines>[1]): Command {
  return command((doc, { from, to, empty }) => {
    const first = doc.lineAt(from);
    // 选区末端刚好在下一行的行首时，不修改那一行。
    const last = doc.lineAt(empty ? to : to - 1);
    const formatted = formatLines(doc.sliceString(first.from, last.to), kind);
    if (!empty) return replace(first.from, last.to, formatted);
    const offset = Math.max(0, from - first.from + formatted.length - first.length);
    return replace(first.from, last.to, formatted, offset, 0);
  });
}

function link(image: boolean) {
  return command((doc, { from, to }, state) => {
    const marks = state.field(layoutField, false)?.marks;
    if (marks?.some(mark => (mark.kind === 'fence' || mark.kind === 'indented' || mark.kind === 'code') &&
      mark.from < from && to < mark.to)) return;
    // 已有排版结果包括跨行和参考式链接。刚输入的内容只需解析选区所在行。
    const known = !image && marks?.find(mark => mark.kind === 'link' && mark.openEnd > mark.from &&
      mark.from <= from && to <= mark.to && from < mark.to && to > mark.from);
    if (known && known.kind === 'link') return replace(known.from, known.to, doc.sliceString(known.openEnd, known.closeStart));
    const start = doc.lineAt(from).from;
    const source = doc.sliceString(start, doc.lineAt(to).to);
    const match = linkAt(source, from - start, to - start, image, markdownOptions);
    if (match === false) return;
    if (match) return replace(start + match.from, start + match.to, match.label);
    const text = doc.sliceString(from, to);
    const label = text || (image ? '图片描述' : '链接文字');
    const prefix = image ? '![' : '[';
    const url = 'https://';
    const body = prefix + label + '](';
    // 插图时直接粘贴地址，保留已有选区作为替代文本。
    const address = image || text.length > 0;
    return replace(from, to, body + url + ')', address ? body.length : prefix.length, address ? url.length : label.length);
  });
}

// 回车续写和退格退出列表都依赖引擎确认的行首标记，代码示例不会被当成列表。
export function editPrefix(view: EditorView, backspace: boolean): boolean {
  const { state } = view;
  const { main, ranges } = state.selection;
  if (view.composing || state.readOnly || ranges.length !== 1 || !main.empty) return false;
  const line = state.doc.lineAt(main.head);
  const edit = prefixEdit(line.text, line.from, main.head, backspace, state.field(layoutField).marks);
  if (!edit) return false;
  view.dispatch({
    changes: { from: edit.from, to: main.head, insert: Text.of(edit.insert.split('\n')) },
    selection: { anchor: edit.from + edit.insert.length },
    annotations: isolateHistory.of('full'),
    userEvent: backspace ? 'delete.backward' : 'input.type',
    scrollIntoView: true,
  });
  return true;
}

export function setHeading(view: EditorView, level: number) {
  const { state } = view;
  if (state.readOnly) return;
  const { from, to } = state.selection.main;
  const first = state.doc.lineAt(from);
  const last = state.doc.lineAt(to === from ? to : to - 1);
  const insert = level ? '#'.repeat(level) + ' ' : '';
  const changes = [];
  for (let n = first.number; n <= last.number; n++) {
    const line = state.doc.line(n);
    const prefix = headingPrefix(line.text);
    if (prefix !== insert) changes.push({ from: line.from, to: line.from + prefix.length, insert });
  }
  if (!changes.length) return;
  const change = state.changes(changes);
  view.dispatch({
    changes: change,
    selection: state.selection.map(change, 1),
    annotations: isolateHistory.of('full'),
    userEvent: 'input.format',
    scrollIntoView: true,
  });
}

export const formatCommands = {
  heading: lines('heading'),
  bold: surround('**', '粗体'),
  italic: surround('*', '斜体'),
  strike: surround('~~', '删除线'),
  quote: lines('quote'),
  bullet: lines('bullet'),
  ordered: lines('ordered'),
  task: lines('task'),
  inlineCode: surround('`', '代码'),
  codeBlock: surround('`', '代码', true),
  inlineMath: surround('$', 'x^2'),
  mathBlock: surround('$$', 'x^2', true),
  tip: surround(':::', '提示内容', true),
  link: link(false),
  image: link(true),
  table: command((doc, { from, to }) => {
    const cell = doc.sliceString(from, to).replaceAll('|', '\\|').replaceAll('\n', ' ') || '列名';
    const before = (doc.lineAt(from).from < from ? '\n' : '') + '| ';
    const table = before + cell + ' | 列名 |\n| --- | --- |\n| 内容 | 内容 |\n';
    return replace(from, to, table, before.length, cell.length);
  }),
  rule: command((doc, { to }) => {
    const at = doc.lineAt(to).to;
    const rule = (at ? '\n\n' : '') + '---\n\n';
    return replace(at, at, rule, rule.length, 0);
  }),
} satisfies Record<string, Command>;

export type FormatName = keyof typeof formatCommands;
