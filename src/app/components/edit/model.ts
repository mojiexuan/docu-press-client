import { StateEffect, StateField, type EditorState, type Transaction } from '@codemirror/state';
import { tableLayout, type TableLayout } from 'markdown-it-docu-press/editor';
import type { renderWriting, WritingMark } from './render';

type Layout = Pick<ReturnType<typeof renderWriting>, 'marks' | 'tables' | 'blocks'>;
export const setPreview = StateEffect.define<Layout>();

// 等待 Worker 时沿用仍然有效的排版。正文内连续输入不会让标题和代码块反复跳回普通字号。
// 一旦修改了定界符，立即展开源码，不让旧范围遮住新输入。
function mapped(mark: WritingMark, tr: Transaction): WritingMark | undefined {
  const { changes } = tr;
  const touched = changes.touchesRange(mark.from, mark.to);
  if (touched === 'cover') return;
  if (touched) {
    let start: number, end: number;
    if ('openEnd' in mark) {
      start = mark.openEnd;
      end = mark.closeStart;
    } else if (mark.kind === 'fence') {
      start = tr.startState.doc.lineAt(mark.from).to + 1;
      end = mark.closed ? mark.closingFrom - 1 : mark.to;
    } else return;
    let valid = true;
    changes.iterChangedRanges((from, to) => {
      if (to < mark.from || from > mark.to) return;
      if (from < start || to > end) valid = false;
    });
    if (!valid) return;
  }
  const from = changes.mapPos(mark.from, 1);
  const to = changes.mapPos(mark.to, touched ? 1 : -1);
  if (from >= to) return;
  if (mark.kind === 'fence') return {
    ...mark, from, to, closingFrom: changes.mapPos(mark.closingFrom),
    // Worker 返回前不允许复制已经过期的代码。
    copyText: touched ? undefined : mark.copyText,
  };
  if ('openEnd' in mark) return {
    ...mark, from, to, openEnd: changes.mapPos(mark.openEnd, -1), closeStart: changes.mapPos(mark.closeStart, 1),
  };
  return { ...mark, from, to };
}

function mapTables(tables: TableLayout[], tr: Transaction) {
  if (!tables.length) return tables;
  const result: TableLayout[] = [];
  const source = tr.newDoc.toString();
  for (const table of tables) {
    const start = table.rows[0].line.from;
    const end = Math.max(table.divider.to, table.rows.at(-1)!.line.to);
    // 表格内连续按 Tab 不等待下一帧。仅对引擎已确认的表格，用同一个布局函数更新单元格。
    const next = tableLayout(source, tr.changes.mapPos(start, -1), tr.changes.mapPos(end, 1));
    if (next) result.push(next);
  }
  return result;
}

export const layoutField = StateField.define<Layout>({
  create: () => ({ marks: [], tables: [], blocks: [] }),
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(setPreview)) return effect.value;
    if (!tr.docChanged) return value;
    const marks: WritingMark[] = [];
    for (const mark of value.marks) {
      const next = mapped(mark, tr);
      if (next) marks.push(next);
    }
    const { changes } = tr;
    const blocks = value.blocks.filter(b => !changes.touchesRange(b.from, b.to)).map(block => ({
      ...block,
      from: changes.mapPos(block.from, -1), to: changes.mapPos(block.to, 1),
      editAt: block.editAt == null ? undefined : changes.mapPos(block.editAt, 1),
    }));
    return { marks, blocks, tables: mapTables(value.tables, tr) };
  },
});

export function tablesFor(state: EditorState): readonly TableLayout[] {
  return state.field(layoutField, false)?.tables ?? [];
}
