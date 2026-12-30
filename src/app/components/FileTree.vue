<template>
  <div class="file-list">
    <div
      ref="tree"
      class="tree"
      role="tree"
      aria-label="笔记文件"
      :aria-activedescendant="rows.length ? 'entry-' + index : undefined"
      :aria-busy="files.busy"
      :class="{ 'drop-root': dropTarget && dropTarget === files.root }"
      tabindex="0"
      @keydown.self="onKey"
      @click="select(rows[0])"
      @contextmenu.prevent="showMenu($event, rows[0])"
      @dragover="dragOver"
      @dragleave="dragLeave"
      @drop="drop"
      @dragend="clearDrag"
    >
      <template v-for="(row, i) in rows" :key="row.item.path">
        <div
          v-if="draft?.item !== row.item"
          :id="'entry-' + i"
          class="row"
          :class="{ root: !row.parent, target: dropTarget === row.item.path }"
          :data-index="i"
          :style="indent(row.depth)"
          role="treeitem"
          :aria-level="row.depth + 1"
          :aria-current="row.item.path === files.current?.path"
          :aria-selected="i === index"
          :aria-expanded="row.expanded"
          :title="row.item.path"
          :draggable="!!row.parent && !files.busy"
          @click.stop="activate(row)"
          @contextmenu.stop.prevent="showMenu($event, row)"
          @dragstart="dragStart($event, row)"
        >
          <ChevronRight v-if="row.expanded !== undefined" class="arrow" :size="13" />
          <FileIcon :directory="row.item.type === 'directory'" :expanded="row.expanded" />
          <span class="text-overflow-ellipsis-1">{{ row.item.fileName }}</span>
        </div>
        <div
          v-if="draft && (draft.item || draft.parent) === row.item"
          class="row editing"
          :style="indent(row.depth + (draft.item ? 0 : 1))"
          @click.stop
          @contextmenu.stop
        >
          <FileIcon :directory="draft.kind === 'directory'" />
          <input
            v-focus
            v-model="name"
            :readonly="files.busy"
            :aria-label="draft.kind === 'file' ? '笔记名称' : '文件夹名称'"
            :placeholder="draft.kind === 'file' ? '笔记名称' : '文件夹名称'"
            @keydown.stop="editKey"
            @blur="!files.busy && (draft = undefined)"
          />
        </div>
      </template>
      <div v-if="!draft && !files.busy && (!files.tree || (rows[0]?.expanded && rows.length === 1))" class="empty">
        <p>{{ files.tree ? '文件夹为空' : '笔记目录不可用' }}</p>
        <button @click.stop="create('file', files.tree)">新建笔记</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { preferences } from '../../preferences';
import { ChevronRight } from '@lucide/vue';
import { computed, nextTick, ref, shallowRef, useTemplateRef, watch } from 'vue';
import type { FileType, Menu } from '../../types/global';
import useFileStore from '../stores/file';
import { contains, itemName } from '../stores/tree';
import FileIcon from './FileIcon.vue';

type Row = { item: FileType; parent?: FileType; depth: number; expanded?: boolean };
type Draft = { kind: FileType['type']; parent: FileType; item?: FileType };

const files = useFileStore();
const tree = useTemplateRef('tree');
const selected = ref('');
const draft = shallowRef<Draft>();
const name = ref('');
const rows = computed(() => {
  const visible: Row[] = [];
  function visit(item: FileType, depth: number, parent?: FileType) {
    const expanded = item.type === 'directory' ? files.expanded.has(item.path) : undefined;
    visible.push({ item, parent, depth, expanded });
    if (expanded) item.children?.forEach(child => visit(child, depth + 1, item));
  }
  if (files.tree) visit(files.tree, 0);
  return visible;
});
const index = computed(() => Math.max(0, rows.value.findIndex(row => row.item.path === selected.value)));
const indent = (depth: number) => ({ paddingLeft: Math.min(6 + depth * 14, 80) + 'px' });

watch(() => files.root, () => {
  selected.value = '';
  draft.value = undefined;
});
watch(() => files.current?.path, path => { selected.value = path ?? ''; }, { immediate: true });

function select(row?: Row) {
  selected.value = row?.item.path ?? '';
  tree.value?.focus({ preventScroll: true });
}

function scrollToSelection() {
  void nextTick(() => tree.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }));
}

function activate(row: Row) {
  if (files.busy) return;
  select(row);
  void files.select(row.item);
}

function destination(row?: Row) {
  return row?.item.type === 'directory' ? row.item : row?.parent;
}

async function create(kind: Draft['kind'], parent = destination(rows.value[index.value])) {
  if (files.busy) return;
  if (!parent) {
    await files.openDefault();
    parent = files.tree;
  }
  if (!parent || (!files.expanded.has(parent.path) && !await files.expand(parent))) return;
  name.value = '';
  draft.value = { kind, parent };
}
function highlight(path: string) {
  selected.value = path;
  tree.value?.focus({ preventScroll: true });
  scrollToSelection();
}
defineExpose({ create, highlight });

function rename({ item, parent }: Row) {
  if (!parent || files.busy) return;
  name.value = item.fileName;
  draft.value = { kind: item.type, parent, item };
}

const vFocus = {
  mounted(input: HTMLInputElement) {
    input.focus({ preventScroll: true });
    input.setSelectionRange(0, draft.value?.item?.name.length ?? 0);
    input.scrollIntoView({ block: 'nearest' });
  },
};

async function editKey(event: KeyboardEvent) {
  if (event.isComposing || !draft.value || files.busy) return;
  if (event.key !== 'Escape' && event.key !== 'Enter') return;
  event.preventDefault();
  const { item, parent, kind } = draft.value;
  const documentId = files.documentId;
  if (event.key === 'Enter' && name.value.trim() && name.value !== item?.fileName) {
    const ok = item ? await files.rename(item, name.value) : await files.create(parent, kind, name.value);
    if (!ok) return;
    if (item) selected.value = item.path;
    else {
      const fileName = itemName(name.value, kind, undefined, preferences.extension);
      selected.value = parent.children?.find(child => child.fileName === fileName)?.path ?? parent.path;
    }
  }
  draft.value = undefined;
  // 新建笔记后由新挂载的编辑器接收输入，重命名和创建目录时留在树上。
  if (files.documentId === documentId) tree.value?.focus({ preventScroll: true });
  scrollToSelection();
}

function showMenu(event: MouseEvent, row?: Row) {
  if (files.busy) return;
  select(row);
  const parent = destination(row);
  const menus: Menu[] = [
    { label: '新建笔记', click: () => create('file', parent) },
    { label: '新建文件夹', click: () => create('directory', parent) },
  ];
  if (row?.parent) menus.push(
    { label: '重命名', keyboard: ['F2'], click: () => rename(row) },
    { label: '移到回收站', keyboard: ['Delete'], click: () => files.trash(row.item) },
  );
  if (row) menus.push({ label: '在文件管理器中显示', click: () => files.reveal(row.item) });
  window.jxt.showContentMenu?.({ x: event.clientX, y: event.clientY, menus });
}

function onKey(event: KeyboardEvent) {
  if (files.busy || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const i = index.value;
  const row = rows.value[i];
  if (!row) return;
  switch (event.key) {
    case 'ArrowUp': select(rows.value[Math.max(0, i - 1)]); break;
    case 'ArrowDown': select(rows.value[i + 1] ?? row); break;
    case 'Home': select(rows.value[0]); break;
    case 'End': select(rows.value.at(-1)); break;
    case 'ArrowRight':
      if (row.expanded === false) void files.expand(row.item);
      else if (rows.value[i + 1]?.parent === row.item) select(rows.value[i + 1]);
      break;
    case 'ArrowLeft':
      if (row.expanded) void files.toggle(row.item);
      else if (row.parent) selected.value = row.parent.path;
      break;
    case 'Enter': case ' ': if (!event.repeat) activate(row); break;
    case 'F2': rename(row); break;
    case 'Delete': if (row.parent && !event.repeat) void files.trash(row.item); break;
    default: return;
  }
  event.preventDefault();
  scrollToSelection();
}

const dragging = shallowRef<Row>();
const dropTarget = ref('');

function dragStart(event: DragEvent, row: Row) {
  if (!event.dataTransfer || !row.parent || files.busy) return event.preventDefault();
  dragging.value = row;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('application/x-docupress-entry', '1');
}

function target(event: DragEvent) {
  const source = dragging.value;
  const element = (event.target as Element).closest<HTMLElement>('[data-index]');
  const folder = element ? rows.value[Number(element.dataset.index)]?.item : files.tree;
  if (!source || files.busy || folder?.type !== 'directory' || folder === source.parent ||
      contains(source.item.path, folder.path)) return;
  return folder;
}

function dragOver(event: DragEvent) {
  if (!dragging.value || !event.dataTransfer) return;
  event.preventDefault();
  dropTarget.value = target(event)?.path ?? '';
  event.dataTransfer.dropEffect = dropTarget.value ? 'move' : 'none';
}

function dragLeave(event: DragEvent) {
  if (!tree.value?.contains(event.relatedTarget as Node | null)) dropTarget.value = '';
}

function clearDrag() {
  dragging.value = undefined;
  dropTarget.value = '';
}

async function drop(event: DragEvent) {
  if (!dragging.value) return;
  event.preventDefault();
  const folder = target(event);
  const { item } = dragging.value;
  clearDrag();
  if (folder && await files.move(item, folder)) {
    selected.value = item.path;
    scrollToSelection();
  }
}
</script>

<style scoped>
.file-list {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  font-size: 13px;
}

.tree {
  flex: 1;
  overflow: auto;
  padding: 6px;
}

.row {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 29px;
  padding-right: 8px;
  border-radius: 4px;
  cursor: default;
  line-height: 20px;
}

.root {
  font-weight: 600;
}

.arrow {
  flex: none;
  color: #74747a;
  margin-right: -3px;
}

.row[aria-expanded="true"] .arrow { transform: rotate(90deg); }
.row:not([aria-expanded]) .file-icon { margin-left: 16px; }
.row:hover, button:enabled:hover { background: #0000000a; }
.row[aria-selected="true"]:not(.root), .tree:focus .row[aria-selected="true"] { background: #e7e7e8; }
.tree:focus-visible .row[aria-selected="true"] { outline: 1px solid #a8b4bf; outline-offset: -1px; }
.row[aria-current="true"] { color: #1b1b1d; font-weight: 600; }
.row[aria-current="true"]::after {
  content: '';
  flex: none;
  width: 5px;
  height: 5px;
  margin-left: auto;
  border-radius: 50%;
  background: #5c768e;
}

.tree.drop-root { box-shadow: inset 0 0 0 1px #7a99b6; }
.tree .row.target {
  background: #dce9f5;
  box-shadow: inset 0 0 0 1px #7a99b6;
}

.editing input {
  padding: 2px 4px;
  border: 1px solid #7a99b6;
  border-radius: 3px;
  flex: 1;
  min-width: 0;
  font: inherit;
  user-select: text;
}

.empty {
  margin-top: 20px;
  text-align: center;
  color: var(--jxt-text-color-5);
}

button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: inherit;
  font-size: 12px;
  padding: 6px;
  border-radius: 4px;
}
button:focus-visible { outline: 1px solid #7a99b6; }
.empty button { margin-top: 4px; color: #416485; }

</style>
