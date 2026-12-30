<template>
  <header class="titlebar">
    <img class="logo" src="../../assets/favicon.ico" alt="DocuPress" @contextmenu.prevent="inspect">
    <nav ref="navigation" aria-label="主菜单" @mousedown.prevent>
      <div v-for="(group, i) in menus" :key="group.label" class="group"
        @mouseenter="active !== -1 && show(i)">
        <button class="trigger" aria-haspopup="menu" :aria-expanded="active === i"
          @click="active === i ? close() : show(i)" @keydown.down.prevent="show(i, 0)">
          {{ group.label }}
        </button>
        <div v-if="active === i" class="popup" role="menu" :aria-label="group.label">
          <template v-for="(item, j) in group.items" :key="item.label">
            <hr v-if="item.divider" role="separator">
            <div class="menu-row" role="none" @mouseenter="select(j, item.children && !item.disabled?.() ? -1 : null)">
              <button :role="item.checked ? 'menuitemcheckbox' : 'menuitem'" tabindex="-1"
                :aria-checked="item.checked?.()" :class="{ selected: selected === j }"
                :disabled="item.disabled?.()" :aria-haspopup="item.children ? 'menu' : undefined"
                :aria-expanded="item.children ? selected === j && child !== null : undefined"
                @click="execute(item, j)">
                <Check v-if="item.checked?.()" class="check" :size="14" />
                {{ item.label }}<kbd v-if="item.shortcut">{{ item.shortcut }}</kbd>
                <ChevronRight v-if="item.children" class="arrow" :size="14" aria-hidden="true" />
              </button>
              <div v-if="item.children && selected === j && child !== null && !item.disabled?.()"
                class="popup submenu" role="menu" :aria-label="item.label">
                <button v-for="(option, k) in item.children" :key="option.label" role="menuitem" tabindex="-1"
                  :class="{ selected: child === k }" @mouseenter="child = k" @click="execute(option)">
                  <component :is="option.icon" :size="15" :stroke-width="1.6" aria-hidden="true" />
                  {{ option.label }}
                </button>
              </div>
            </div>
          </template>
        </div>
      </div>
      <button class="trigger" title="设置 (Ctrl+,)" @mouseenter="close" @click="invoke('open_settings')">设置</button>
    </nav>

    <div class="drag" data-tauri-drag-region></div>
    <div class="title text-overflow-ellipsis-1">
      <span v-if="files.isEdit" aria-label="未保存">●</span>{{ title }}
    </div>
    <div class="controls" @mousedown.prevent>
      <button class="pin" :title="pinned ? '取消置顶' : '置顶'" :aria-pressed="pinned" @click="togglePin">
        <svg width="20" height="20" viewBox="0 0 48 48" fill="none" stroke="currentColor"
          stroke-width="3" stroke-linejoin="round" aria-hidden="true">
          <path d="M10.6963 17.5042C13.3347 14.8657 16.4701 14.9387 19.8781 16.8076L32.62 9.74509L31.8989 4.78683L43.2126 16.1005L38.2656 15.3907L31.1918 28.1214C32.9752 31.7589 33.1337 34.6647 30.4953 37.3032C30.4953 37.3032 26.235 33.0429 22.7171 29.525L6.44305 41.5564L18.4382 25.2461C14.9202 21.7281 10.6963 17.5042 10.6963 17.5042Z" />
        </svg>
      </button>
      <button title="最小化" @click="appWindow.minimize()"><Minus :size="16" /></button>
      <button :title="maximized ? '还原' : '最大化'" @click="appWindow.toggleMaximize()">
        <component :is="maximized ? Copy : Square" :size="13" />
      </button>
      <button class="close" title="关闭" @click="appWindow.close()"><X :size="16" /></button>
    </div>
  </header>
  <div v-if="progress || exportedPath" class="export-notice" role="status">
    <template v-if="progress">
      <LoaderCircle class="spinner" :size="16" aria-hidden="true" />
      正在导出 {{ progress }}…
    </template>
    <template v-else>
      <CircleCheck class="success" :size="16" aria-hidden="true" />
      <span class="text-overflow-ellipsis-1">已导出 {{ exportedPath.split(/[\\/]/).pop() }}</span>
      <button @click="showExport">显示文件</button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useTemplateRef, watch, type Component } from 'vue';
import { Check, ChevronRight, CircleCheck, Copy, FileCode, FileImage, FileText, FileType, LoaderCircle, Minus, Square, X } from '@lucide/vue';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { revealItemInDir } from '@tauri-apps/plugin-opener';
import { activeDialog, showError } from '../../dialog';
import { updateState } from '../../updates';
import { exportNote } from '../export';
import useFileStore from '../stores/file';
import {
  editorAction, exporting, fileView, focusMode, panel, quickOpen, sidebar, sourceMode, typewriterMode, type EditorAction,
} from './edit/workspace';

const files = useFileStore();
const appWindow = getCurrentWindow();
const pinned = ref(false);
const maximized = ref(false);
const title = computed(() => (files.fileName || '未命名') + ' - DocuPress');
watch(title, value => { document.title = value; }, { immediate: true });

function inspect(event: MouseEvent) {
  if (!import.meta.env.DEV) return;
  window.jxt.showContentMenu?.({
    x: event.clientX, y: event.clientY,
    menus: [{ label: '检查', click: () => invoke('open_devtools') }],
  });
}

async function togglePin() {
  await appWindow.setAlwaysOnTop(!pinned.value);
  pinned.value = await appWindow.isAlwaysOnTop();
}

async function syncMaximized() {
  maximized.value = await appWindow.isMaximized();
}

function showPanel(name: 'files' | 'outline') {
  panel.value = name;
  sidebar.value = true;
}

interface Item {
  label: string;
  shortcut?: string;
  run?: () => void;
  icon?: Component;
  children?: Item[];
  disabled?: () => boolean;
  divider?: boolean;
  checked?: () => boolean;
}

function edit(label: string, action: EditorAction, shortcut?: string, divider = false): Item {
  return { label, shortcut, divider, run: () => editorAction.value?.(action) };
}

const formats = [
  { format: 'pdf', label: 'PDF', icon: FileText },
  { format: 'html', label: 'HTML', icon: FileCode },
  { format: 'docx', label: 'Word (.docx)', icon: FileType },
  { format: 'png', label: 'PNG 长图', icon: FileImage },
] as const;
const progress = ref('');
const exportedPath = ref('');
let clearNotice: number | undefined;
const cannotExport = () => exporting.value || files.busy || files.importing || !files.text.trim();

async function startExport(option: typeof formats[number]) {
  if (cannotExport()) return;
  exporting.value = true;
  window.clearTimeout(clearNotice);
  exportedPath.value = '';
  try {
    const path = await exportNote(option.format, () => { progress.value = option.label; });
    if (path) {
      exportedPath.value = path;
      clearNotice = window.setTimeout(() => { exportedPath.value = ''; }, 5500);
    }
  } finally {
    exporting.value = false;
    progress.value = '';
  }
}

async function showExport() {
  const path = exportedPath.value;
  exportedPath.value = '';
  try {
    await revealItemInDir(path);
  } catch (error) {
    await showError('无法显示文件', error);
  }
}

const fileItems: Item[] = [
  { label: '新建', shortcut: 'Ctrl+N', run: files.newDraft },
  { label: '打开文件…', shortcut: 'Ctrl+O', run: files.openFile },
  { label: '快速打开…', shortcut: 'Ctrl+P', run: () => {
    fileView.value = 'list';
    showPanel('files');
    quickOpen.value++;
  } },
  { label: '保存', shortcut: 'Ctrl+S', run: files.save, divider: true },
  { label: '另存为…', shortcut: 'Ctrl+Shift+S', run: files.saveAs },
  { label: '导出', divider: true, disabled: cannotExport,
    children: formats.map(option => ({ ...option, run: () => startExport(option) })),
  },
];
const headingItems = [
  ...(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const).map((key, i) =>
    edit('标题 ' + (i + 1), key, 'Ctrl+' + (i + 1))),
  edit('正文', 'paragraph', 'Ctrl+0'),
];
const viewItems: Item[] = [
  { label: '侧边栏', shortcut: 'Ctrl+Shift+L', run: () => { sidebar.value = !sidebar.value; }, checked: () => sidebar.value },
  { label: '文件列表', run: () => { fileView.value = 'list'; showPanel('files'); },
    checked: () => sidebar.value && panel.value === 'files' && fileView.value === 'list' },
  { label: '文件树', run: () => { fileView.value = 'tree'; showPanel('files'); },
    checked: () => sidebar.value && panel.value === 'files' && fileView.value === 'tree' },
  { label: '大纲', run: () => showPanel('outline'), checked: () => sidebar.value && panel.value === 'outline' },
  { label: '源代码模式', shortcut: 'Ctrl+/', run: () => { sourceMode.value = !sourceMode.value; },
    checked: () => sourceMode.value, divider: true },
  { label: '专注模式', shortcut: 'F8', run: () => { focusMode.value = !focusMode.value; },
    checked: () => focusMode.value },
  { label: '打字机模式', shortcut: 'F9', run: () => { typewriterMode.value = !typewriterMode.value; },
    checked: () => typewriterMode.value },
];
const menus: { label: string; items: Item[] }[] = [
  { label: '文件', items: fileItems },
  { label: '编辑', items: [
    edit('撤销', 'undo', 'Ctrl+Z'), edit('重做', 'redo', 'Ctrl+Y'),
    edit('全选', 'selectAll', 'Ctrl+A', true), edit('查找和替换', 'search', 'Ctrl+F'),
  ] },
  { label: '段落', items: [
    ...headingItems, edit('引用', 'quote', undefined, true), edit('无序列表', 'bullet'),
    edit('有序列表', 'ordered'), edit('任务列表', 'task'), edit('代码块', 'codeBlock', 'Ctrl+Shift+K', true),
    edit('公式块', 'mathBlock', 'Ctrl+Shift+M'), edit('表格', 'table', 'Ctrl+T'),
    edit('水平分割线', 'rule'), edit('提示框', 'tip'),
  ] },
  { label: '格式', items: [
    edit('加粗', 'bold', 'Ctrl+B'), edit('斜体', 'italic', 'Ctrl+I'),
    edit('删除线', 'strike', 'Ctrl+Shift+X'), edit('行内代码', 'inlineCode'), edit('行内公式', 'inlineMath'),
    edit('超链接', 'link', 'Ctrl+K', true), edit('图像', 'image', 'Ctrl+Shift+I'),
  ] },
  { label: '视图', items: viewItems },
];

const navigation = useTemplateRef('navigation');
const active = ref(-1);
const selected = ref(-1);
// null 为收起，-1 为鼠标展开但尚未指向具体格式。
const child = ref<number | null>(null);
function select(row: number, childRow: number | null = null) {
  selected.value = row;
  child.value = childRow;
}
function show(index: number, row = -1) {
  active.value = index;
  select(row);
}
function close() { show(-1); }
function execute(item: Item, row = selected.value) {
  if (item.disabled?.()) return;
  if (item.children) return select(row, 0);
  close();
  item.run?.();
}
function closeOutside(event: PointerEvent) {
  if (!navigation.value?.contains(event.target as Node)) close();
}

// 文本编辑快捷键交给 CodeMirror，避免重复执行和抢走查找框的按键。
const shortcuts = [...fileItems, ...headingItems, ...viewItems,
  { label: '设置', shortcut: 'Ctrl+,', run: () => invoke('open_settings') },
];
function onKey(event: KeyboardEvent) {
  if (activeDialog.value || updateState.visible || event.isComposing || event.altKey) return;
  const mod = event.ctrlKey || event.metaKey;
  if (mod || (!event.shiftKey && (event.key === 'F8' || event.key === 'F9'))) {
    const key = event.code === 'Slash' ? '/' : event.key.toUpperCase();
    const shortcut = (mod ? 'Ctrl+' : '') + (event.shiftKey ? 'Shift+' : '') + key;
    const item = shortcuts.find(entry => entry.shortcut === shortcut);
    close();
    if (!item) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) execute(item);
    return;
  }
  if (active.value < 0) return;
  const items = menus[active.value].items;
  const item = items[Math.max(0, selected.value)];
  if (child.value !== null && item.children) {
    const count = item.children.length;
    switch (event.key) {
      case 'ArrowDown': child.value = (child.value + 1) % count; break;
      case 'ArrowUp': child.value = child.value <= 0 ? count - 1 : child.value - 1; break;
      case 'ArrowRight': child.value = Math.max(0, child.value); break;
      case 'ArrowLeft': case 'Escape': child.value = null; break;
      case 'Enter': execute(item.children[Math.max(0, child.value)]); break;
      default: close(); return;
    }
  } else switch (event.key) {
    case 'ArrowDown': selected.value = (selected.value + 1) % items.length; break;
    case 'ArrowUp': selected.value = selected.value <= 0 ? items.length - 1 : selected.value - 1; break;
    case 'ArrowRight':
      if (item.children) execute(item);
      else show((active.value + 1) % menus.length, 0);
      break;
    case 'ArrowLeft': show((active.value + menus.length - 1) % menus.length, 0); break;
    case 'Enter': execute(item); break;
    case 'Escape': close(); break;
    default: close(); return;
  }
  event.preventDefault();
  event.stopPropagation();
}

const unlisten = appWindow.onResized(syncMaximized);
onMounted(async () => {
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('pointerdown', closeOutside, true);
  window.addEventListener('blur', close);
  await syncMaximized();
  pinned.value = await appWindow.isAlwaysOnTop();
});
onUnmounted(() => {
  window.clearTimeout(clearNotice);
  window.removeEventListener('keydown', onKey, true);
  window.removeEventListener('pointerdown', closeOutside, true);
  window.removeEventListener('blur', close);
  void unlisten.then(stop => stop());
});
</script>

<style scoped>
.titlebar {
  display: flex;
  align-items: center;
  position: relative;
  z-index: var(--jxt-z-index-888);
  height: var(--jxt-head-bar-title-height);
  user-select: none;
  color: #4c4c4c;
  background: white;
  font: 13px "Segoe UI", "Microsoft YaHei UI", sans-serif;
}

.logo { width: 17px; height: 17px; margin: 0 8px 0 12px; }
nav, .controls { display: flex; align-items: center; }
button { color: inherit; font: inherit; }
button:focus-visible { outline: 1px solid #8c9eb3; outline-offset: -1px; }
.group { position: relative; }
.trigger { padding: 5px 9px; border-radius: 4px; }
.trigger:is(:hover, [aria-expanded=true]), .selected, .controls button:hover { background: #eee; }
.drag { height: 100%; flex: 1; }

.title {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  max-width: calc(100% - 610px);
  pointer-events: none;
  color: #666;
}
.title span { margin-right: 6px; font-size: 9px; vertical-align: 2px; }

.controls button {
  display: grid;
  place-items: center;
  width: 45px;
  height: var(--jxt-head-bar-title-height);
}
.controls .pin { color: var(--jxt-text-color-1); }
.controls .pin:focus-visible { outline-color: var(--jxt-main-color); }
.controls .pin[aria-pressed=true] { color: var(--jxt-main-color); }
.pin[aria-pressed=true] svg { fill: currentColor; transform: rotate(-45deg); }
@media (prefers-reduced-motion: no-preference) {
  .pin svg { transition: transform .3s ease-in-out; }
}
.controls .close:hover { color: white; background: #c42b1c; }

.popup {
  position: absolute;
  top: calc(100% + 2px);
  left: 0;
  min-width: 220px;
  width: max-content;
  padding: 4px;
  border-radius: 6px;
  background: white;
  border: 1px solid #00000016;
  box-shadow: 0 5px 18px #0000001c, 0 1px 4px #0000000d;
}
.popup button {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 24px;
  position: relative;
  padding: 6px 14px 6px 28px;
  border-radius: 4px;
}
.menu-row { position: relative; }
.popup button:disabled { color: #aaa; background: none; }
.check { position: absolute; left: 7px; }
.arrow { margin-left: auto; margin-right: -4px; }
.submenu {
  top: -5px;
  left: calc(100% + 3px);
  min-width: 166px;
}
/* 覆盖两层菜单之间的间隙，横移时父项保持选中。 */
.submenu::before { content: ""; position: absolute; inset: 0 100% 0 -6px; }
.submenu button { gap: 10px; padding: 7px 12px; }
.submenu svg { color: var(--jxt-text-color-5); }
.popup kbd { margin-left: auto; font: inherit; color: #777; }
.popup hr { margin: 4px; border: 0; border-top: 1px solid #e6e6e6; }

.export-notice {
  position: fixed;
  left: 50%;
  bottom: calc(var(--jxt-tools-bar-height) + 14px);
  transform: translateX(-50%);
  z-index: var(--jxt-z-index-777);
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: min(460px, 80vw);
  padding: 10px 14px;
  border: 1px solid var(--jxt-border-color-1);
  border-radius: 8px;
  box-shadow: var(--jxt-box-shadow-2);
  background: white;
  font: 13px "Segoe UI", "Microsoft YaHei UI", sans-serif;
  user-select: none;
}
.export-notice svg, .export-notice button { flex: none; }
.export-notice button { margin-left: 6px; color: #bb4016; }
.export-notice button:hover { text-decoration: underline; }
.success { color: var(--jxt-text-color-4); }
@media (prefers-reduced-motion: no-preference) {
  .spinner { animation: spin .9s linear infinite; }
}
@keyframes spin { to { transform: rotate(360deg); } }
</style>
