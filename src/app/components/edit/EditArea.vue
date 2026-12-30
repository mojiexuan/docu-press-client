<template>
  <div class="document">
    <div ref="editor" class="editor dp-markdown" data-theme="light" :style="appearance"
      :class="[sourceMode ? 'source' : 'writing', { 'is-focused': focusMode, typewriter: typewriterMode }]"
      @mousedown.capture="followLink" @click="handleAnchor" />
    <footer class="status">
      <button :aria-pressed="sidebar" title="侧边栏 (Ctrl+Shift+L)" aria-label="侧边栏"
        @mousedown.prevent @click="sidebar = !sidebar"><PanelLeft :size="15" /></button>
      <button :aria-pressed="sourceMode" title="源代码模式 (Ctrl+/)" aria-label="源代码模式"
        @mousedown.prevent @click="sourceMode = !sourceMode"><CodeXml :size="16" /></button>
      <span v-if="sourceMode">第 {{ line }} 行，第 {{ column }} 列</span>
      <span v-if="importing" role="status">正在保存图片…</span>
      <span v-if="error" class="error" role="alert">{{ error }}</span>
      <span class="count" :title="lineCount + ' 行 · UTF-8 · ' + lineEnding">
        {{ selected ? '已选 ' + selected + ' / ' : '' }}{{ characters }} 字
      </span>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { CodeXml, PanelLeft } from '@lucide/vue';
import { EditorView, type ViewUpdate } from '@codemirror/view';
import { undo, redo, selectAll } from '@codemirror/commands';
import { openSearchPanel } from '@codemirror/search';
import { openUrl } from '@tauri-apps/plugin-opener';
import 'markdown-it-docu-press/full.css';
import './editor.css';
import './inline.css';
import { showDialog, showError } from '../../../dialog';
import { preferences, writingStyle } from '../../../preferences';
import { configureSource, createSource } from './source';
import { imageInput } from './image-input';
import { createImageCache, createPreview } from './preview';
import { formatCommands, setHeading } from './format';
import { editorAction, sourceMode, sidebar, focusMode, typewriterMode, type EditorAction } from './workspace';
import { slug } from 'markdown-it-docu-press/editor';
import { setPreview } from './model';
import { writingField } from './writing';
import type { Heading } from './render';

const props = defineProps<{
  md: string;
  path?: string;
  root?: string;
  importing: boolean;
  importImages: (files: File[]) => Promise<string[]>;
}>();
const emit = defineEmits<{ change: [markdown: string]; outline: [headings: Heading[]] }>();
const editor = useTemplateRef('editor');
const appearance = computed(() => ({
  ...writingStyle(),
  '--writing-tab-size': preferences.tabSize,
  '--writing-width': preferences.pageWidth ? preferences.pageWidth + 'px' : '100%',
}));
const line = ref(1);
const column = ref(1);
const lineCount = ref(1);
const selected = ref(0);
const error = ref('');
const eol = props.md.match(/\r\n?|\n/)?.[0] ?? '\n';
const lineEnding = eol === '\r\n' ? 'CRLF' : eol === '\r' ? 'CR' : 'LF';
const initial = props.md.replace(/\r\n?/g, '\n');
const characters = ref(count(initial));
const images = createImageCache();
let view: EditorView;
let renderer: ReturnType<typeof createPreview>;
let headings: Heading[] = [];
let imageFrame = 0;
let centerFrame = 0;

function count(text: string) {
  return text.replace(/\s/gu, '').length;
}

function centerCaret() {
  if (!typewriterMode.value || centerFrame) return;
  centerFrame = requestAnimationFrame(() => {
    centerFrame = 0;
    if (!typewriterMode.value || !view.hasFocus) return;
    view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head, { y: 'center' }) });
  });
}

function refreshImages() {
  if (imageFrame) return;
  imageFrame = requestAnimationFrame(() => {
    imageFrame = 0;
    images.refresh(view.contentDOM, props.path, props.root);
  });
}

function onUpdate(update: ViewUpdate) {
  const { state, docChanged, selectionSet, viewportChanged } = update;
  if (viewportChanged || state.field(writingField) !== update.startState.field(writingField)) refreshImages();
  if (!docChanged && !selectionSet) return;
  centerCaret();
  const { head, from, to } = state.selection.main;
  const cursor = state.doc.lineAt(head);
  line.value = cursor.number;
  column.value = head - cursor.from + 1;
  selected.value = count(state.doc.sliceString(from, to));
  if (!docChanged) return;

  const text = state.doc.toString();
  lineCount.value = state.doc.lines;
  characters.value = count(text);
  // 排版只改变显示。撤销回初始状态时，混用换行符的文档也保留磁盘原文。
  emit('change', text === initial ? props.md : eol === '\n' ? text : text.replaceAll('\n', eol));
  renderer.update(text);
}

function runCommand(action: EditorAction) {
  if (action === 'focus') return view.focus();
  if (action === 'search') return openSearchPanel(view);
  const commands = { ...formatCommands, undo, redo, selectAll };
  if (!(action in commands)) {
    setHeading(view, action === 'paragraph' ? 0 : Number(action[1]));
  } else {
    commands[action as keyof typeof commands](view);
  }
  view.focus();
}

function jumpToHeading(id: string) {
  const heading = headings.find(item => item.id === id);
  if (!heading) return;
  const pos = view.state.doc.line(Math.min(heading.line, view.state.doc.lines)).from;
  view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'start', yMargin: 28 }) });
  view.focus();
}

async function navigate(href: string) {
  if (href.startsWith('#')) {
    if (href.startsWith('#dp-heading-')) return jumpToHeading(href.slice(1));
    let target: string;
    try { target = decodeURIComponent(href.slice(1)); } catch { return; }
    return jumpToHeading('dp-heading-' + slug(target));
  }
  if (!/^https?:\/\//i.test(href)) return;
  const open = await showDialog({
    kind: 'link', title: '在浏览器中打开链接？', message: href, action: '打开链接',
  });
  if (!open) return;
  try { await openUrl(href); }
  catch (error) { await showError('无法打开链接', error); }
}

function followLink(event: MouseEvent) {
  if (!(event.ctrlKey || event.metaKey) || !(event.target instanceof Element)) return;
  const href = event.target.closest<HTMLElement>('[data-href]')?.dataset.href;
  if (!href) return;
  event.preventDefault();
  event.stopPropagation();
  navigate(href);
}

function handleAnchor(event: MouseEvent) {
  const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
  if (!link) return;
  event.preventDefault();
  navigate(link.getAttribute('href')!);
}

defineExpose({ jumpToHeading });
watch([() => props.path, () => props.root], refreshImages);
watch(typewriterMode, () => {
  view.focus();
  view.requestMeasure();
  centerCaret();
}, { flush: 'post' });
watch(appearance, () => view.requestMeasure(), { flush: 'post' });
watch([sourceMode, () => preferences.tabSize, () => preferences.autoPair, () => preferences.lineNumbers], ([source], [previous]) => {
  configureSource(view, source, preferences);
  if (source !== previous) view.focus();
}, { flush: 'post' });

onMounted(() => {
  renderer = createPreview(result => {
    error.value = 'error' in result ? result.error : '';
    headings = 'headings' in result ? result.headings : [];
    emit('outline', headings);
    const layout = 'error' in result ? { blocks: [], tables: [], marks: [] } : result;
    view.dispatch({ effects: setPreview.of(layout) });
  });
  const input = imageInput(props.importImages, message => {
    void showError('图片导入失败', message);
  });
  view = createSource(editor.value!, initial, sourceMode.value, onUpdate, input, preferences);
  lineCount.value = view.state.doc.lines;
  editorAction.value = runCommand;
  renderer.update(initial);
  if (!initial || typewriterMode.value) view.focus();
  centerCaret();
});

onBeforeUnmount(() => {
  editorAction.value = undefined;
  cancelAnimationFrame(centerFrame);
  cancelAnimationFrame(imageFrame);
  renderer.destroy();
  view.destroy();
  images.destroy();
});
</script>
