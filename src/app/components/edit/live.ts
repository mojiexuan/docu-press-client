import { Decoration, WidgetType, type EditorView } from '@codemirror/view';
import type { EditorState, Range } from '@codemirror/state';
import type { RenderBlock } from './render';
import { disposeCodeControls, mountPreviewCode } from './code-copy.ts';

const names = { math: '公式', image: '图片', container: '容器', api: '接口文档', table: '表格' };

// 在视口底部插入内容时，CodeMirror 只保证光标可见。按需让出预览高度，
// 对很长的预览则优先保留正在输入的行。
function revealPreview(view: EditorView, dom: HTMLElement) {
  view.requestMeasure({
    key: dom,
    read(view) {
      if (!dom.isConnected || !view.hasFocus) return 0;
      const viewport = view.scrollDOM.getBoundingClientRect();
      const overflow = dom.getBoundingClientRect().bottom + 16 - viewport.bottom;
      if (overflow <= 0) return 0;
      const caret = view.coordsAtPos(view.state.selection.main.head);
      if (!caret || caret.top > viewport.bottom) return 0;
      return Math.min(overflow, caret.top - viewport.top - 48);
    },
    write(delta, view) {
      if (delta > 0) view.scrollDOM.scrollBy(0, Math.ceil(delta));
    },
  });
}

// 输出始终由关闭了原始 HTML 的 DocuPress 引擎生成。编辑时只读的渲染结果
// 置于源码所在行下方，图片加载、公式变高时不会推走输入行。
export function renderedDOM(view: EditorView, block: RenderBlock, live = false): HTMLElement {
  const doc = view.dom.ownerDocument;
  const inline = block.inline && !live;
  const dom = doc.createElement(inline ? 'span' : 'div');
  // 继承编辑器外层的主题与用户设置。嵌套 dp-markdown 会重置主题变量。
  dom.className = inline ? 'md-inline' : 'md-block';
  dom.dataset.kind = block.kind;
  const measure = () => live ? revealPreview(view, dom) : view.requestMeasure();
  dom.addEventListener('load', measure, true);
  dom.addEventListener('toggle', measure, true);
  dom.addEventListener('error', event => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement) || img.hasAttribute('data-local-image')) return;
    img.dataset.imageError = 'true';
    img.title = '图片加载失败，请检查地址';
    measure();
  }, true);
  dom.innerHTML = block.html;
  if (!inline && (block.kind === 'container' || block.kind === 'api')) mountPreviewCode(dom);
  if (live) {
    dom.classList.add('md-live');
    dom.setAttribute('role', 'group');
    dom.setAttribute('aria-label', names[block.kind] + '预览');
    for (const details of dom.querySelectorAll('details')) details.open = true;
    dom.addEventListener('mousedown', event => event.preventDefault());
    measure();
  }
  if (block.kind === 'image') {
    const img = dom.querySelector('img');
    if (img) {
      const hint = doc.createElement('span');
      hint.className = 'md-image-hint';
      if (img.hasAttribute('data-local-image')) {
        hint.textContent = '无法读取图片，请检查路径和访问权限';
      } else if (!img.hasAttribute('src') || /^https?:\/\/$/i.test(img.getAttribute('src')!)) {
        img.dataset.imageError = 'true';
        hint.textContent = '请填写图片地址';
      } else {
        hint.textContent = '图片加载失败，请检查地址';
      }
      dom.append(hint);
      if (live && img.alt) {
        const caption = doc.createElement('span');
        caption.className = 'md-image-caption';
        caption.textContent = img.alt;
        dom.append(caption);
      }
    }
  }
  return dom;
}

class LivePreview extends WidgetType {
  destroy(dom: HTMLElement) { disposeCodeControls(dom); }

  readonly block: RenderBlock;
  constructor(block: RenderBlock) {
    super();
    this.block = block;
  }

  eq(other: LivePreview) {
    return this.block.kind === other.block.kind && this.block.html === other.block.html;
  }

  toDOM(view: EditorView) {
    return renderedDOM(view, this.block, true);
  }
}

export function addLivePreview(state: EditorState, block: RenderBlock, ranges: Range<Decoration>[]) {
  const { from, to } = block;
  const last = state.doc.lineAt(to);
  if (block.inline) {
    ranges.push(Decoration.mark({ class: 'cm-md-expression' }).range(from, to));
  } else {
    const first = state.doc.lineAt(from);
    const source = Decoration.line({ class: 'cm-md-live-source' });
    for (let n = first.number; n <= last.number; n++) ranges.push(source.range(state.doc.line(n).from));
  }
  ranges.push(Decoration.widget({
    block: true, side: 1, widget: new LivePreview(block),
  }).range(last.to));
}
