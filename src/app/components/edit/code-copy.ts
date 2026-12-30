import { BlockWrapper, WidgetType, type EditorView } from '@codemirror/view';
import { mountCodeBlocks } from 'markdown-it-docu-press/dom';

const controls = new WeakMap<HTMLElement, () => void>();

function mount(root: HTMLElement) {
  const dispose = mountCodeBlocks(root);
  for (const button of root.querySelectorAll<HTMLButtonElement>('.dp-code-copy')) {
    // 单击按钮不改变原有选区，也不触发容器的「点击进入编辑」。
    button.onmousedown = event => {
      event.preventDefault();
      event.stopPropagation();
    };
  }
  controls.set(root, dispose);
}

export function disposeCodeControls(dom: HTMLElement) {
  controls.get(dom)?.();
  controls.delete(dom);
}

export const codeWrapper = BlockWrapper.create({
  tagName: 'div', attributes: { class: 'cm-md-code-block' },
});

export class CodeCopy extends WidgetType {
  readonly text: string;

  constructor(text: string) {
    super();
    this.text = text;
  }

  eq(other: CodeCopy) { return other.text === this.text; }

  toDOM(view: EditorView) {
    const doc = view.dom.ownerDocument;
    const root = doc.createElement('span');
    root.className = 'dp-code cm-md-copy';
    const body = root.appendChild(doc.createElement('span'));
    body.className = 'dp-code-body';
    // 引擎绑定时取得 code 元素。只将按钮和读屏反馈放进编辑器，
    // 不让额外的正文参与选区、查找、输入法或无障碍朗读。
    const pre = body.appendChild(doc.createElement('pre'));
    pre.appendChild(doc.createElement('code')).textContent = this.text;
    mount(root);
    pre.remove();
    return root;
  }

  destroy(dom: HTMLElement) { disposeCodeControls(dom); }
}

// 自定义容器等预览已有高亮后的 HTML，直接增强其代码块。
export function mountPreviewCode(dom: HTMLElement) {
  const blocks = dom.querySelectorAll('pre:has(> code)');
  if (!blocks.length) return;
  for (const pre of blocks) {
    if (pre.parentElement?.matches('.dp-code-body')) continue;
    const wrapper = dom.ownerDocument.createElement('div');
    wrapper.className = 'dp-code';
    const body = wrapper.appendChild(dom.ownerDocument.createElement('div'));
    body.className = 'dp-code-body';
    pre.replaceWith(wrapper);
    body.append(pre);
  }
  mount(dom);
}
