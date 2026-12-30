import { isolateHistory } from '@codemirror/commands';
import { Text } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { closingFence, mayOpenFence } from 'markdown-it-docu-press/editor';
import { markdownOptions } from '../../markdownOptions.ts';

export function completeFence(view: EditorView): boolean {
  const { state } = view;
  const { main, ranges } = state.selection;
  if (view.composing || state.readOnly || ranges.length !== 1 || !main.empty) return false;

  const line = state.doc.lineAt(main.head);
  if (main.head !== line.to || !mayOpenFence(line.text)) return false;
  const closing = closingFence(state.doc.toString(), main.head, markdownOptions);
  if (!closing) return false;
  const { indent, marks } = closing;

  view.dispatch({
    changes: { from: line.to, insert: Text.of(['', indent, indent + marks]) },
    selection: { anchor: line.to + 1 + indent.length },
    annotations: isolateHistory.of('full'),
    userEvent: 'input.complete',
    scrollIntoView: true,
  });
  return true;
}
