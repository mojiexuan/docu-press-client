<template>
  <div class="bar">
    <button v-if="panel === 'files' && fileView === 'list'" class="icon left" title="快速打开 (Ctrl+P)"
      aria-label="快速打开 (Ctrl+P)" :aria-pressed="searching" @click="searching ? list?.closeSearch() : list?.find()"><Search :size="15" /></button>
    <button v-else-if="panel === 'files'" class="icon left" title="新建文件夹" aria-label="新建文件夹"
      :disabled="files.busy" @click="tree?.create('directory')"><FolderPlus :size="16" /></button>
    <button class="tab" :aria-pressed="panel === 'files'" @click="panel = 'files'">文件</button>
    <button class="tab" :aria-pressed="panel === 'outline'" @click="panel = 'outline'">大纲</button>
    <button v-if="panel === 'files'" class="icon right" title="新建笔记" aria-label="新建笔记"
      :disabled="files.busy" @click="create"><SquarePen :size="16" /></button>
  </div>
  <div v-show="panel === 'files'" class="files">
    <FileList v-if="fileView === 'list'" ref="list" v-model:searching="searching" :order="order" @locate="showInTree" />
    <FileTree v-else ref="tree" />
    <div class="footer">
      <button class="open" title="打开文件 (Ctrl+O)" :disabled="files.busy" @click="files.openFile()">
        <FileText :size="15" />打开文件…
      </button>
      <button class="icon" :title="switchLabel" :aria-label="switchLabel" @click="switchView">
        <ListTree v-if="fileView === 'list'" :size="17" /><List v-else :size="17" />
      </button>
      <button class="icon" title="更多操作" aria-label="更多操作" aria-haspopup="menu" :disabled="files.busy"
        @click="more"><Ellipsis :size="17" /></button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, toRef, useTemplateRef, watch } from 'vue';
import { Ellipsis, FileText, FolderPlus, List, ListTree, Search, SquarePen } from '@lucide/vue';
import type { Menu } from '../../types/global';
import useFileStore from '../stores/file';
import { preferences } from '../../preferences';
import { watchNotes } from '../stores/noteWatcher';
import { fileView, panel, quickOpen } from './edit/workspace';
import FileList from './FileList.vue';
import FileTree from './FileTree.vue';

const files = useFileStore();
const tree = useTemplateRef('tree');
const list = useTemplateRef('list');
const order = toRef(preferences, 'fileOrder');
const searching = ref(false);
const switchLabel = computed(() => fileView.value === 'list' ? '切换到文件树' : '切换到文件列表');

function switchView() {
  fileView.value = fileView.value === 'list' ? 'tree' : 'list';
}

async function showInTree(path: string) {
  fileView.value = 'tree';
  await nextTick();
  tree.value?.highlight(path);
}

watch(quickOpen, () => list.value?.find(), { flush: 'post' });
watch(fileView, view => {
  searching.value = false;
  if (view === 'tree') void files.refresh();
});

// 文件事件和窗口重新获得焦点共用刷新逻辑，不覆盖正在输入的文件名。
let pending = false;
function reload() {
  if (files.busy) { pending = true; return; }
  pending = false;
  if (fileView.value === 'list') void list.value?.refresh();
  else void files.refresh();
}
watch(() => files.busy, busy => { if (!busy && pending) reload(); });
watch(() => files.root, (root, _, cleanup) => cleanup(watchNotes(root, reload)), { immediate: true });
onMounted(() => window.addEventListener('focus', reload));
onUnmounted(() => window.removeEventListener('focus', reload));
function create() {
  if (fileView.value === 'tree') void tree.value?.create('file');
  else list.value?.create();
}
function more(event: MouseEvent) {
  const { right, top } = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const menus: Menu[] = [{ label: '新建笔记', click: create }];
  if (fileView.value === 'tree') {
    menus.push({ label: '新建文件夹', click: () => tree.value?.create('directory') });
  } else {
    menus.push(
      { label: '按修改时间排序', divider: true, checked: order.value.startsWith('modified'),
        click: () => { order.value = 'modified-desc'; } },
      { label: '按文件名排序', checked: order.value.startsWith('name'),
        click: () => { order.value = 'name-asc'; } },
      { label: '降序排列', checked: order.value.endsWith('desc'), click: () => {
        order.value = order.value.startsWith('name')
          ? (order.value === 'name-desc' ? 'name-asc' : 'name-desc')
          : (order.value === 'modified-desc' ? 'modified-asc' : 'modified-desc');
      } },
    );
  }
  menus.push(
    { label: switchLabel.value, divider: true, click: switchView },
    { label: '刷新', click: files.refresh },
  );
  window.jxt.showContentMenu?.({ x: right, y: top - 4, above: true, menus });
}
</script>

<style scoped>
.files { flex: 1; display: flex; flex-direction: column; min-height: 0; }
.bar, .footer, button {
  display: flex;
  align-items: center;
}
.bar {
  flex: none;
  height: 42px;
  position: relative;
  justify-content: center;
  gap: 22px;
}
button {
  color: #68686b;
  justify-content: center;
  font-size: 13px;
}
.tab {
  position: relative;
  height: 100%;
  letter-spacing: 1px;
  padding: 0 3px;
}
.tab[aria-pressed="true"] { font-weight: 600; color: #252526; }
.tab[aria-pressed="true"]::after {
  position: absolute;
  inset: auto 2px 4px;
  height: 2px;
  background: #525252;
  content: '';
}
.bar .icon { width: 28px; height: 28px; border-radius: 4px; }
.left, .right { position: absolute; transition: opacity 120ms; }
@media (hover: hover) {
  :global(.sidebar:not(:hover):not(:focus-within) .bar .icon:not([aria-pressed="true"])) { opacity: 0; }
}
.left { left: 9px; }
.right { right: 9px; }
button:enabled:is(:hover, :focus-visible) { color: #171717; }
button:focus-visible { outline: 1px solid #a1b0bd; }
button:disabled { opacity: 0.4; }
button:not(.tab):enabled:hover, .icon[aria-pressed="true"] { background: #0000000a; }
.footer {
  flex: none;
  height: var(--status-bar-height);
  box-shadow: var(--status-bar-divider);
  padding: 0 7px;
  gap: 1px;
}
.footer button {
  height: var(--status-button-size);
  border-radius: 4px;
}
.footer .icon { width: var(--status-button-size); }
.open {
  gap: 6px;
  margin-right: auto;
  padding: 0 7px;
  font-size: 12px;
  line-height: 18px;
}
</style>
