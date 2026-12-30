import type { EditorState, Range } from '@codemirror/state';
import { Decoration, WidgetType, type BlockWrapper, type EditorView } from '@codemirror/view';
import { CodeCopy, codeWrapper } from './code-copy.ts';
import type { WritingMark } from './render';

type Span = { from: number; to: number };
const hidden = Decoration.replace({});
const marker = Decoration.mark({ class: 'cm-md-marker' });
const tags = { bold: 'strong', italic: 'em', strike: 's', code: 'code', link: 'a' } as const;

class Checkbox extends WidgetType {
  readonly offset: number;
  readonly checked: boolean;

  constructor(offset: number, checked: boolean) {
    super();
    this.offset = offset;
    this.checked = checked;
  }

  eq(other: Checkbox) {
    return other.offset === this.offset && other.checked === this.checked;
  }

  toDOM(view: EditorView) {
    const box = view.dom.ownerDocument.createElement('input');
    box.type = 'checkbox';
    box.className = 'cm-md-checkbox task-list-item-checkbox';
    box.checked = this.checked;
    box.disabled = view.state.readOnly;
    box.setAttribute('aria-label', '任务完成状态');
    box.onmousedown = event => event.preventDefault();
    box.onchange = () => {
      if (view.state.readOnly) return;
      view.dispatch({
        changes: { from: this.offset, to: this.offset + 1, insert: box.checked ? 'x' : ' ' },
        userEvent: 'input.task',
      });
    };
    return box;
  }
}

// 这个适配层不读取或解析 Markdown。标记、正文范围和目标地址由同一版引擎结果提供。
export function inlineDecorations(
  state: EditorState, focused: boolean, blocked: readonly Span[], marks: readonly WritingMark[],
  { source, wrappers }: { source?: boolean; wrappers?: Range<BlockWrapper>[] } = {},
): Range<Decoration>[] {
  const { doc, selection } = state;
  const result: Range<Decoration>[] = [];
  const excluded = [...blocked].sort((a, b) => a.from - b.from);
  const quoted = new Set<number>();

  function selected({ from, to }: Span, edges = false) {
    return focused && selection.ranges.some(range =>
      edges && range.empty ? range.head >= from && range.head <= to : range.to > from && range.from < to);
  }
  function decorate(decoration: Decoration, from: number, to: number) {
    if (from < to) result.push(decoration.range(from, to));
  }
  function line(from: number, className: string) {
    result.push(Decoration.line({ class: className }).range(from));
  }

  let index = 0;
  for (const mark of marks) {
    const { kind, from, to } = mark;
    if (from < 0 || to <= from || to > doc.length) continue;
    while (index < excluded.length && excluded[index].to <= from) index++;
    const block = excluded[index];
    if (block && block.from <= from && to <= block.to) continue;
    if (kind === 'highlight') {
      decorate(Decoration.mark({ class: mark.className }), from, to);
    } else if (source) {
      decorate(Decoration.mark({ class: 'md-source-' + kind }), from, to);
    } else if (kind === 'heading') {
      const first = doc.lineAt(from), last = doc.lineAt(to);
      const active = selected(mark, true);
      for (let n = first.number; n <= last.number - Number(mark.setext); n++) {
        line(doc.line(n).from, 'cm-md-heading cm-md-h' + mark.level);
      }
      if (mark.setext && !active) line(last.from, 'cm-md-underline');
      decorate(active ? marker : hidden, from, mark.openEnd);
      decorate(active ? marker : hidden, mark.closeStart, to);
    } else if ('openEnd' in mark) {
      const syntax = selected(mark) ? marker : hidden;
      decorate(syntax, from, mark.openEnd);
      // 原生标签直接使用引擎样式。链接只保存目标，避免编辑时触发 WebView 导航。
      decorate(Decoration.mark({
        tagName: tags[mark.kind], class: 'cm-md-' + kind,
        attributes: mark.href ? { 'data-href': mark.href, title: 'Ctrl / ⌘ + 点击打开链接' } : undefined,
      }), mark.openEnd, mark.closeStart);
      decorate(syntax, mark.closeStart, to);
    } else if (kind === 'fence' || kind === 'indented' || kind === 'metadata') {
      const first = doc.lineAt(from), last = doc.lineAt(to);
      const active = selected(mark, true);
      if (kind !== 'metadata') wrappers?.push(codeWrapper.range(first.from, to));
      if (mark.copyText) {
        result.push(Decoration.widget({ widget: new CodeCopy(mark.copyText), side: -1 }).range(first.from));
      }
      for (let n = first.number; n <= last.number; n++) {
        const row = doc.line(n);
        if (kind === 'metadata') { line(row.from, 'md-metadata'); continue; }
        const top = n === first.number, bottom = n === last.number;
        let classes = 'cm-md-fence';
        if (top) classes += ' cm-md-fence-start';
        if (bottom) classes += ' cm-md-fence-end';
        if (kind === 'fence' && (top || (mark.closed && bottom))) {
          if (!active) classes += ' cm-md-fence-cap';
          decorate(active ? marker : hidden, top ? from : mark.closingFrom, row.to);
        }
        line(row.from, classes);
      }
    } else if (kind === 'quote') {
      const row = doc.lineAt(from);
      if (!quoted.has(row.number)) line(row.from, 'cm-md-quote');
      quoted.add(row.number);
      decorate(selected(row, true) ? marker : hidden, from, to);
    } else if (kind === 'rule') {
      const active = selected(mark, true);
      if (!active) line(doc.lineAt(from).from, 'cm-md-rule');
      decorate(active ? marker : hidden, from, to);
    } else {
      const row = doc.lineAt(from);
      line(row.from, 'cm-md-list');
      if (kind === 'task' && !selected(mark, true)) {
        decorate(Decoration.replace({ widget: new Checkbox(to - 2, mark.checked) }), from, to);
        line(row.from, 'task-list-item-label');
      } else if (selected(row, true)) {
        decorate(marker, from, to);
      } else if (kind === 'bullet') {
        decorate(hidden, from, to);
        line(row.from, 'cm-md-bullet');
      }
    }
  }
  return result;
}
