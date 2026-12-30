<template>
  <header data-tauri-drag-region>
    <span v-if="saveState === 'error'" role="alert">未能保存设置，请重试</span>
    <button aria-keyshortcuts="Escape" aria-label="关闭设置" @click="close"><X :size="17" /></button>
  </header>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { X } from '@lucide/vue';
import { saveState } from '../../preferences';

function close() { void getCurrentWindow().close(); }
function onKey(event: KeyboardEvent) {
  if (!event.defaultPrevented && !event.isComposing && event.key === 'Escape') close();
}
onMounted(() => window.addEventListener('keydown', onKey));
onUnmounted(() => window.removeEventListener('keydown', onKey));
</script>

<style scoped>
header {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  height: 38px;
  flex: none;
}
span { pointer-events: none; }
button {
  width: 32px;
  height: 30px;
  margin-right: 6px;
  border-radius: var(--radius-control);
  color: var(--muted);
  display: grid;
  place-items: center;
}
button:hover { background: var(--hover); color: var(--ink); }
</style>
