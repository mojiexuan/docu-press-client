import { ref, shallowRef } from 'vue';
import type { FormatName } from './format';

// 窗口级视图状态，切换文档时继续沿用。编辑命令由当前文档接收。
export const sidebar = ref(true);
export const exporting = ref(false);
export const sourceMode = ref(false);
export const focusMode = ref(false);
export const typewriterMode = ref(false);
export const quickOpen = ref(0);
export const fileView = ref<'list' | 'tree'>('list');
export const panel = ref<'files' | 'outline'>('files');

export type EditorAction = FormatName | 'undo' | 'redo' | 'search' | 'focus' | 'selectAll'
  | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'paragraph';
export const editorAction = shallowRef<(action: EditorAction) => void>();
