import { isolateHistory } from '@codemirror/commands';
import type { EditorState, Range } from '@codemirror/state';
import { Decoration, type EditorView } from '@codemirror/view';
import type { TableLayout } from 'markdown-it-docu-press/editor';
import { tablesFor } from './model.ts';

const pipe = Decoration.mark({ class: 'cm-md-pipe' });

function findTable(tables: readonly TableLayout[], pos: number) {
  return tables.find(({ rows, divider }) =>
    pos >= rows[0].line.from && pos <= (rows.length === 1 ? divider.to : rows.at(-1)!.line.to));
}

export function tableAt(state: EditorState, pos: number) {
  return findTable(tablesFor(state), pos);
}

// 单元格仍是 CodeMirror 正文，输入法、选择、格式快捷键和撤销共用同一份文档。
export function decorateTable(state: EditorState, ranges: Range<Decoration>[], tables: readonly TableLayout[]) {
  const { from, to, head } = state.selection.main;
  const table = findTable(tables, head);
  if (!table || from < table.rows[0].line.from || to > table.rows.at(-1)!.line.to) return Decoration.none;
  const { rows, divider, align } = table;
  if (from <= divider.to && to >= divider.from) return Decoration.none;
  const cells: Range<Decoration>[] = [];
  ranges.push(Decoration.line({ class: 'cm-md-table-divider' }).range(divider.from));
  ranges.push(Decoration.replace({}).range(divider.from, divider.to));
  for (const [index, row] of rows.entries()) {
    const style = !index ? 'cm-md-table-head' : index % 2 ? '' : 'cm-md-table-alt';
    ranges.push(Decoration.line({ class: 'cm-md-table-row ' + style }).range(row.line.from));
    for (const [i, cell] of row.cells.entries()) {
      // 引擎给出的内容范围已排除管道和两端空格。分隔符不参与列宽计算。
      if (cell.from < cell.anchor) ranges.push(pipe.range(cell.from, cell.anchor));
      if (cell.head < cell.to) ranges.push(pipe.range(cell.head, cell.to));
      const active = head >= cell.from && (head < cell.to || head === row.line.to);
      cells.push(Decoration.mark({
        class: 'cm-md-cell' + (active ? ' cm-md-cell-active' : ''),
        attributes: { 'data-column': String(i), style: 'text-align:' + align[i] },
      }).range(cell.from, cell.to));
    }
  }
  return Decoration.set(cells);
}

export function moveCell(view: EditorView, backward: boolean) {
  const { state } = view;
  if (view.composing || state.readOnly || state.selection.ranges.length > 1) return false;
  const { from, to, head } = state.selection.main;
  const table = tableAt(state, head);
  if (!table) return false;
  const cells = table.rows.flatMap(row => row.cells);
  const index = cells.findIndex((cell, i) =>
    from >= cell.from && to <= cell.to && (from !== cell.to || cells[i + 1]?.from !== from));
  if (index < 0) return false;
  const target = cells[index + (backward ? -1 : 1)];
  if (target) {
    view.dispatch({ selection: { anchor: target.anchor, head: target.head }, scrollIntoView: true });
  } else if (backward) {
    view.dispatch({ selection: { anchor: cells[0].anchor }, scrollIntoView: true });
  } else {
    const end = table.rows.length === 1 ? table.divider.to : table.rows.at(-1)!.line.to;
    view.dispatch({
      changes: { from: end, insert: '\n|' + '  |'.repeat(table.align.length) },
      selection: { anchor: end + 3 },
      annotations: isolateHistory.of('full'), userEvent: 'input.table', scrollIntoView: true,
    });
  }
  return true;
}
