import { type ChangeSet, Facet, RangeSet, StateEffect, StateField, type EditorState, type Range } from '@codemirror/state';
import { BlockWrapper, Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { disposeCodeControls } from './code-copy.ts';
import { layoutField, setPreview } from './model.ts';
import type { RenderBlock } from './render';
import { decorateTable, tableAt } from './table.ts';
import { addLivePreview, renderedDOM } from './live.ts';
import { inlineDecorations } from './inline.ts';

// 源码和写作共用一份 EditorState，切换模式无需重建编辑器或清空历史。
export const plainSource = Facet.define<boolean, boolean>({ combine: values => !!values[0] });
export const setFocus = StateEffect.define<boolean>();
const holdLayout = StateEffect.define<boolean>();

class RenderedMarkdown extends WidgetType {
  destroy(dom: HTMLElement) { disposeCodeControls(dom); }

  readonly block: RenderBlock;
  constructor(block: RenderBlock) {
    super();
    this.block = block;
  }

  eq(other: RenderedMarkdown) {
    return this.block.from === other.block.from && this.block.inline === other.block.inline
      && this.block.editAt === other.block.editAt && this.block.html === other.block.html;
  }

  toDOM(view: EditorView) {
    const { from, editAt } = this.block;
    const dom = renderedDOM(view, this.block);
    dom.addEventListener('mousedown', event => {
      if (event.button !== 0 || event.target instanceof Element && event.target.closest('summary, a')) return;
      event.preventDefault();
      const target = event.target instanceof Element ? event.target : null;
      let line = view.state.doc.lineAt(from);
      const row = target?.closest('tr');
      if (row) {
        const offset = row.rowIndex + (row.rowIndex ? 1 : 0);
        line = view.state.doc.line(Math.min(view.state.doc.lines, line.number + offset));
      }
      const cell = target?.closest('td, th');
      const column = cell instanceof HTMLTableCellElement ? cell.cellIndex : -1;
      const position = row && column >= 0 ? tableAt(view.state, from)?.rows[row.rowIndex]?.cells[column] : undefined;
      const anchor = position?.head ?? editAt ?? (row ? line.from : from);
      view.dispatch({ selection: { anchor }, effects: setFocus.of(true), scrollIntoView: true });
      view.focus();
    });
    return dom;
  }
}

interface Writing {
  wrappers?: RangeSet<BlockWrapper>;
  holding?: boolean;
  focused: boolean;
  live?: RenderBlock;
  blocks: RenderBlock[];
  decorations: DecorationSet;
  cells?: DecorationSet;
  source?: DecorationSet;
}

function mapBlock(block: RenderBlock, changes: ChangeSet): RenderBlock {
  return {
    ...block,
    from: changes.mapPos(block.from, -1),
    to: changes.mapPos(block.to, 1),
    editAt: block.editAt == null ? undefined : changes.mapPos(block.editAt, 1),
  };
}

function decorate(state: EditorState, focused: boolean, previous?: RenderBlock): Writing {
  const { marks, tables, blocks } = state.field(layoutField);
  if (state.facet(plainSource)) {
    const ranges = inlineDecorations(state, false, [], marks, { source: true });
    for (const block of blocks) {
      ranges.push(Decoration.mark({ class: 'md-source-' + block.kind }).range(block.from, block.to));
    }
    return { focused, blocks, decorations: Decoration.none, source: Decoration.set(ranges, true) };
  }
  const ranges: Range<Decoration>[] = [];
  const blocked: { from: number; to: number }[] = [];
  const selection = state.selection.main;
  const editing = (b: RenderBlock) => b.kind !== 'table' && b.from < b.to &&
    b.from <= selection.from && selection.to <= b.to && b.to <= state.doc.length;
  let live: RenderBlock | undefined;
  if (focused && state.selection.ranges.length === 1) {
    live = blocks.find(editing) ?? (previous && editing(previous) ? previous : undefined);
  }
  if (live) {
    // 原文完整可编辑，TeX 的星号、图片地址和容器内部不再套用普通段落的隐藏标记。
    blocked.push(live);
    addLivePreview(state, live, ranges);
  }
  for (const block of blocks) {
    const { from, to, inline } = block;
    if (from < 0 || to <= from || to > state.doc.length) continue;
    if (block === live) continue;
    if (focused && state.selection.ranges.some(range => range.empty
      ? !live && range.head >= from && range.head <= to
      : range.from < to && range.to > from)) continue;
    blocked.push(block);
    const decoration = Decoration.replace({ block: !inline, widget: new RenderedMarkdown(block) });
    ranges.push(decoration.range(from, to));
  }
  const wrappers: Range<BlockWrapper>[] = [];
  for (const range of inlineDecorations(state, focused, blocked, marks, { wrappers })) ranges.push(range);
  const cells = focused && !live ? decorateTable(state, ranges, tables) : Decoration.none;
  return { focused, blocks, live, cells, wrappers: BlockWrapper.set(wrappers, true), decorations: Decoration.set(ranges, true) };
}

export const writingField = StateField.define<Writing>({
  create: state => decorate(state, false),
  update(value, tr) {
    let { focused, live, holding } = value;
    const layout = tr.state.field(layoutField);
    if (tr.docChanged) {
      // 连续输入时仅为当前编辑区保留上一帧，收到新结果或离开后立即丢弃。
      if (live) live = tr.changes.touchesRange(live.from, live.to) === 'cover'
        ? undefined : mapBlock(live, tr.changes);
    }
    for (const effect of tr.effects) {
      if (effect.is(holdLayout)) holding = effect.value;
      if (effect.is(setFocus)) focused = effect.value;
      if (effect.is(setPreview)) live = undefined;
    }
    if (holding && !tr.docChanged && !tr.reconfigured) return { ...value, blocks: layout.blocks, live, focused, holding };
    if (!value.holding && !tr.docChanged && !tr.selection && !tr.reconfigured && focused === value.focused &&
        layout === tr.startState.field(layoutField)) return value;
    return decorate(tr.state, focused, live);
  },
  provide: field => [
    EditorView.blockWrappers.from(field, value => value.wrappers ?? RangeSet.empty),
    EditorView.decorations.from(field, value => value.source ?? value.decorations),
    EditorView.outerDecorations.from(field, value => value.cells ?? Decoration.none),
  ],
});

export const writing = [
  layoutField, writingField,
  // 按下鼠标时展开标记会改变字符坐标，导致一次单击意外选中邻近文字。
  // 在 CodeMirror 完成鼠标选区计算之后才重新排版。
  EditorView.domEventHandlers({
    mousedown(event, view) {
      if (event.button !== 0 || view.state.facet(plainSource)) return;
      const win = view.dom.ownerDocument.defaultView!;
      const release = () => {
        win.removeEventListener('mouseup', release);
        win.removeEventListener('blur', release);
        if (view.dom.isConnected) view.dispatch({ effects: holdLayout.of(false) });
      };
      view.dispatch({ effects: holdLayout.of(true) });
      win.addEventListener('mouseup', release);
      win.addEventListener('blur', release);
    },
  }),
  EditorView.focusChangeEffect.of((_, focused) => setFocus.of(focused)),
];
