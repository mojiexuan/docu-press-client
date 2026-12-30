<template>
  <div v-if="searching" class="search">
    <Search :size="14" />
    <input ref="search" v-model="query" placeholder="输入文件名或路径" aria-label="查找文件名或路径"
      @keydown="searchKey" />
    <button title="关闭查找 (Esc)" aria-label="关闭查找" @click="closeSearch"><X :size="14" /></button>
  </div>
  <div ref="list" class="notes" aria-label="笔记列表" @contextmenu.prevent="showMenu($event)">
    <div v-if="editing && !editing.item" class="entry creating" @contextmenu.stop>
      <input v-focus v-model="editing.name" placeholder="笔记名称" aria-label="笔记名称" :readonly="files.busy"
        @blur="cancel" @keydown="editKey" />
    </div>
    <div v-for="(note, i) in notes" :key="note.item.path" class="row"
      :class="{ renaming: editing?.item?.path === note.item.path }">
      <button class="entry note" :aria-current="note.active" :data-path="note.item.path"
        :tabindex="editing?.item?.path === note.item.path ? -1 : 0"
        @click="select(note)" @dblclick="focusEditor" @contextmenu.stop.prevent="showMenu($event, note)"
        @keydown="key($event, note, i)">
        <NoteSummary :path="note.item.path" :root="files.root" :modified="note.modified"
          :text="note.active ? files.text : undefined" :show-folder="note.showFolder" />
      </button>
      <input v-if="editing?.item?.path === note.item.path" v-focus v-model="editing.name"
        aria-label="重命名笔记" :readonly="files.busy" @contextmenu.stop @blur="cancel" @keydown="editKey" />
    </div>
    <div v-if="!editing && !loading && !files.busy && notes.length === 0" class="empty">
      <template v-if="failed || !files.tree">
        <p>无法读取笔记列表</p><button @click="files.refresh()">重新加载</button>
      </template>
      <p v-else-if="query">没有匹配的笔记</p>
      <template v-else>
        <p>暂无笔记</p>
        <button @click="create"><SquarePen :size="14" />新建笔记</button>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Search, SquarePen, X } from '@lucide/vue';
import { computed, nextTick, onUnmounted, ref, shallowRef, useTemplateRef, watch } from 'vue';
import type { FileType, Menu } from '../../types/global';
import useFileStore from '../stores/file';
import { contains, entry, itemName, samePath } from '../stores/tree';
import { editorAction } from './edit/workspace';
import { arrangeNotes, type ListEntry, type Order } from './noteList';
import NoteSummary from './NoteSummary.vue';

type Note = ListEntry & { active: boolean; showFolder: boolean; external?: boolean };
const files = useFileStore();
const props = defineProps<{ order: Order }>();
const emit = defineEmits<{ locate: [path: string] }>();
const searching = defineModel<boolean>('searching', { required: true });
const query = ref('');
const list = useTemplateRef('list');
const search = useTemplateRef('search');
const editing = ref<{ item?: FileType; name: string }>();
const items = shallowRef<ListEntry[]>([]);
const failed = ref(false);
const loading = ref(false);
let request = 0;
let pending = false;
let revealPath = files.current?.path;
let focusPath: string | undefined;

async function refresh() {
  if (editing.value) { pending = true; return; }
  pending = false;
  const id = ++request;
  loading.value = true;
  try {
    const result = await files.listNotes();
    if (id !== request) return;
    items.value = result.map(({ path, modified }) => ({ item: entry(path), modified }));
    failed.value = false;
  } catch {
    if (id !== request) return;
    failed.value = true;
    items.value = [];
  } finally {
    if (id === request) loading.value = false;
  }
}

const notes = computed(() => {
  const current = files.current;
  const rows: Note[] = arrangeNotes(items.value, files.root, query.value, props.order)
    .map(row => ({ ...row, active: !!current && samePath(row.item.path, current.path) }));
  if (!query.value && current && !contains(files.root, current.path)) {
    rows.unshift({ item: current, modified: 0, active: true, external: true, showFolder: false });
  }
  return rows;
});

function button(path: string) {
  return Array.from(list.value?.querySelectorAll<HTMLButtonElement>('.note') ?? [])
    .find(node => samePath(node.dataset.path!, path));
}

// 仅在打开、排序或改名时定位。窗口切回和文件监听触发的刷新保留滚动位置。
function reveal() {
  if (editing.value) return;
  const path = focusPath || revealPath;
  if (!path) return;
  const target = button(path);
  if (!target) return;
  if (focusPath) target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'nearest' });
  focusPath = revealPath = undefined;
}

watch(() => files.root, () => {
  items.value = [];
  editing.value = undefined;
  query.value = '';
  focusPath = undefined;
  revealPath = files.current?.path;
});
watch(() => files.revision, refresh, { immediate: true });
watch(() => files.current?.path, path => {
  revealPath = path;
  if (path && query.value && !notes.value.some(note => note.active)) query.value = '';
  void nextTick(reveal);
});
watch(() => props.order, () => { revealPath = files.current?.path; });
watch(notes, reveal, { flush: 'post' });
watch(editing, value => { if (!value && pending) void refresh(); });
watch(searching, value => { if (!value) query.value = ''; });
onUnmounted(() => { request++; });

async function find() {
  searching.value = true;
  await nextTick();
  search.value?.focus();
  search.value?.select();
}

function focusEditor() {
  editorAction.value?.('focus');
}

function closeSearch() {
  searching.value = false;
  revealPath = files.current?.path;
  void nextTick(() => { reveal(); focusEditor(); });
}

function searchKey(event: KeyboardEvent) {
  if (event.isComposing) return;
  if (event.key === 'Escape') closeSearch();
  else if (event.key === 'ArrowDown') list.value?.querySelector<HTMLButtonElement>('.note')?.focus();
  else if (event.key === 'Enter' && notes.value[0]) void select(notes.value[0], true);
  else return;
  event.preventDefault();
}

const vFocus = {
  mounted(input: HTMLInputElement) {
    input.focus({ preventScroll: true });
    input.setSelectionRange(0, editing.value?.item?.name.length ?? 0);
    input.scrollIntoView({ block: 'nearest' });
  },
};

function create() {
  if (files.busy || !files.tree) return;
  searching.value = false;
  editing.value = { name: '' };
}
defineExpose({ create, refresh, find, closeSearch });

function cancel() {
  if (!files.busy) editing.value = undefined;
}

async function editKey(event: KeyboardEvent) {
  if (event.isComposing || !editing.value || files.busy || !files.tree) return;
  if (event.key !== 'Enter' && event.key !== 'Escape') return;
  event.preventDefault();
  const { item, name } = editing.value;
  let path = item?.path;
  if (event.key === 'Enter' && name.trim() && name !== item?.fileName) {
    if (!await (item ? files.rename(item, name) : files.create(files.tree, 'file', name))) return;
    if (item) {
      path = item.path.slice(0, -item.fileName.length) + itemName(name, 'file', item);
      if (path !== item.path) query.value = '';
    }
  }
  editing.value = undefined;
  focusPath = path;
  await nextTick();
  reveal();
}

let selecting = false;
let queued: Note | undefined;
async function select(note: Note, enter = false) {
  if (selecting) { queued = note; return; }
  if (files.busy || note.external) return;
  selecting = true;
  const ok = await files.select(note.item);
  selecting = false;
  const next = queued;
  queued = undefined;
  if (!ok) {
    if (files.current) button(files.current.path)?.focus();
    return;
  }
  if (next && next.item.path !== note.item.path) return select(next);
  if (enter) closeSearch();
}

function rename(item: FileType) {
  editing.value = { item, name: item.fileName };
}

function key(event: KeyboardEvent, note: Note, index: number) {
  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || files.busy) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
    const buttons = list.value!.querySelectorAll<HTMLButtonElement>('.note');
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 :
      index + (event.key === 'ArrowDown' ? 1 : -1);
    if (target < 0 && search.value) search.value.focus();
    else buttons[target]?.focus();
  } else if (event.key === 'Escape' && searching.value) closeSearch();
  else if (event.key === 'Enter' && searching.value) void select(note, true);
  else if (!note.external && event.key === 'F2') rename(note.item);
  else if (!note.external && event.key === 'Delete' && !event.repeat) void files.trash(note.item);
  else return;
  event.preventDefault();
}

function showMenu(event: MouseEvent, note?: Note) {
  if (files.busy) return;
  const menus: Menu[] = [{ label: '新建笔记', click: create }];
  if (note && !note.external) menus.push(
    { label: '重命名', keyboard: ['F2'], click: () => rename(note.item) },
    { label: '移到回收站', keyboard: ['Delete'], click: () => files.trash(note.item) },
    { label: '在文件树中显示', divider: true, click: async () => {
      if (await files.locate(note.item)) emit('locate', note.item.path);
    } },
  );
  if (note) menus.push({ label: '在文件管理器中显示', click: () => files.reveal(note.item) });
  else menus.push({ label: '打开文件…', keyboard: ['Ctrl', 'O'], click: files.openFile },
    { label: '刷新', click: files.refresh });
  window.jxt.showContentMenu?.({ x: event.clientX, y: event.clientY, menus });
}
</script>

<style scoped>
.notes { flex: 1; overflow: auto; padding-bottom: 12px; scrollbar-width: thin; scrollbar-color: transparent transparent; }
.notes:hover { scrollbar-color: #0002 transparent; }
button { color: inherit; text-align: left; font: inherit; }
.row { position: relative; }
.entry {
  display: flex;
  width: 100%;
  padding: 12px 18px;
  cursor: default;
}
.row::after {
  content: '';
  position: absolute;
  inset: auto 18px 0;
  height: 1px;
  background: #00000012;
  pointer-events: none;
}
.note:hover { background: #00000008; }
.note[aria-current="true"] { background: #e6e6e7; }
button:focus-visible { outline: 1px solid #a1a6ac; outline-offset: -1px; }
.empty { margin: 38px 0; text-align: center; color: #78787d; font-size: 13px; }
.empty button { display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px; margin-top: 6px; color: #48484b; }
.empty button:hover { background: #00000008; border-radius: 4px; }
.renaming :deep(strong) { visibility: hidden; }
.renaming input, .creating input, .search {
  padding: 3px 6px;
  border-radius: 3px;
  border: 1px solid #9ca8b5;
  background: white;
}
.renaming input {
  position: absolute;
  top: 9px;
  left: 12px;
  width: calc(100% - 24px);
}
.search {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 4px 13px 6px;
  color: #808084;
  border-color: #dadadd;
}
.search:focus-within { border-color: #9fa8b2; }
.search button { display: grid; }
.search input { border: 0; padding: 0; background: transparent; }
input { width: 100%; min-width: 0; color: #29292d; font: 13px/20px 'Segoe UI', 'Microsoft YaHei UI', sans-serif; user-select: text; }
</style>
