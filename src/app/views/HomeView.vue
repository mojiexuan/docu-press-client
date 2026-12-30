<template>
  <div class="home">
    <aside v-show="sidebar" class="sidebar" :style="{ width: preferred ? width + 'px' : undefined }">
      <FileTool />
      <nav v-show="panel === 'outline'" class="outline" aria-label="文档大纲">
        <p v-if="!headings.length">暂无标题</p>
        <button
          v-for="heading in headings"
          :key="heading.id"
          class="text-overflow-ellipsis-1"
          :style="{ paddingLeft: 8 + (heading.level - 1) * 10 + 'px' }"
          :title="heading.text"
          @click="editor?.jumpToHeading(heading.id)"
        >{{ heading.text || '无标题' }}</button>
      </nav>
      <div
        class="divider"
        role="separator"
        tabindex="0"
        title="拖动调整侧栏宽度，双击恢复默认"
        aria-label="侧栏宽度"
        aria-orientation="vertical"
        :aria-valuemin="200"
        :aria-valuemax="maximum"
        :aria-valuenow="width"
        @pointerdown="beginResize"
        @pointermove="resize"
        @lostpointercapture="endResize"
        @dblclick.prevent="saveWidth()"
        @keydown.left.prevent="saveWidth(width - 10)"
        @keydown.right.prevent="saveWidth(width + 10)"
      />
    </aside>
    <main @dragover.capture="blockTreeDrop" @drop.capture="blockTreeDrop">
      <EditArea
        ref="editor"
        :key="files.documentId"
        :md="files.initialText"
        :path="files.imageBase"
        :root="files.root"
        :import-images="files.importImages"
        :importing="files.importing"
        @change="files.text = $event"
        @outline="headings = $event"
      />
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue';
import EditArea from '../components/edit/EditArea.vue';
import { panel, sidebar } from '../components/edit/workspace';
import type { Heading } from '../components/edit/render';
import FileTool from '../components/FileTool.vue';
import useFileStore from '../stores/file';

const files = useFileStore();
const editor = useTemplateRef('editor');
const headings = shallowRef<Heading[]>([]);

const viewport = ref(window.innerWidth);
const maximum = computed(() => Math.max(200, Math.min(480, Math.floor(viewport.value * 0.46))));
const clamp = (size: number) => Math.max(200, Math.min(maximum.value, Math.round(size)));
const stored = Number(localStorage.getItem('sidebarWidth'));
const preferred = ref(Number.isFinite(stored) && stored >= 200 ? stored : undefined);
const width = computed(() => clamp(preferred.value ?? Math.min(288, Math.max(220, viewport.value * 0.2))));
let drag: { handle: HTMLElement; id: number; offset: number } | undefined;

function saveWidth(size?: number) {
  preferred.value = size === undefined ? undefined : clamp(size);
  if (preferred.value === undefined) localStorage.removeItem('sidebarWidth');
  else localStorage.setItem('sidebarWidth', String(preferred.value));
}

function beginResize(event: PointerEvent) {
  if (event.button !== 0 || !event.isPrimary || drag) return;
  event.preventDefault(); // 鼠标调整宽度时保持编辑器的焦点和选区。
  const handle = event.currentTarget as HTMLElement;
  handle.setPointerCapture(event.pointerId);
  drag = { handle, id: event.pointerId, offset: event.clientX - width.value };
}

function resize(event: PointerEvent) {
  if (drag && event.pointerId === drag.id) preferred.value = clamp(event.clientX - drag.offset);
}

function endResize() {
  if (!drag) return;
  const { handle, id } = drag;
  drag = undefined;
  if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id);
  saveWidth(preferred.value);
}

function measure() { viewport.value = window.innerWidth; }
watch(sidebar, shown => { if (!shown) endResize(); });
onMounted(() => window.addEventListener('resize', measure));
onBeforeUnmount(() => {
  endResize();
  window.removeEventListener('resize', measure);
});

// 阻止内部文件移动进入编辑器，保留外部图片及选中文本的拖放。
function blockTreeDrop(event: DragEvent) {
  if (!event.dataTransfer?.types.includes('application/x-docupress-entry')) return;
  event.preventDefault();
  event.stopPropagation();
  event.dataTransfer.dropEffect = 'none';
}

watch(() => files.documentId, () => { headings.value = []; });
</script>

<style scoped>
.home {
  --status-bar-height: 34px;
  --status-button-size: 28px;
  --status-bar-divider: inset 0 1px #e8e8e8;
  display: flex;
  height: 100%;
  width: 100%;
}

main {
  flex: 1;
  min-width: 0;
  overflow: hidden;
}

.sidebar {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: none;
  width: clamp(220px, 20vw, 288px);
  max-width: min(46vw, 480px);
  min-width: 200px;
  height: 100%;
  background: #f8f8f8;
  border-right: 1px solid var(--jxt-border-color-1);
  font-family: 'Segoe UI', 'Microsoft YaHei UI', sans-serif;
  user-select: none;
}

.sidebar :deep(:is(button, input)) { font-family: inherit; }

/* 热区从边线向编辑区延伸，避开左栏滚动条。 */
.divider {
  position: absolute;
  inset: 0 -5px 0 auto;
  width: 5px;
  z-index: 2;
  cursor: col-resize;
  touch-action: none;
}

.divider:is(:hover, :active, :focus-visible) {
  box-shadow: inset 2px 0 #8599ad;
}

.outline {
  flex: 1;
  overflow: auto;
  padding: 8px;
}

.outline p {
  margin: 16px 0;
  font-size: 13px;
  color: var(--jxt-text-color-5);
  text-align: center;
}

.outline button {
  display: block;
  width: 100%;
  padding: 6px 8px;
  border-radius: 5px;
  color: inherit;
  text-align: left;
  font-size: 13px;
  line-height: 20px;
}

.outline button:is(:hover, :focus-visible) {
  background: var(--jxt-bg-color-card-3);
  color: #1e1e1e;
}
</style>
