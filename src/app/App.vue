<template>
  <ModalDialog />
  <UpdateDialog v-if="!settingsOpen && !activeDialog" />
  <HeadBar />
  <div class="app">
    <RouterView />
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, watch } from 'vue';
import { RouterView } from 'vue-router';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { preferences } from '../preferences';
import { exporting, fileView, panel, sidebar } from './components/edit/workspace';
import { settingsOpen, updateAction, updateState, useUpdateHost } from '../updates';
import UpdateDialog from './components/UpdateDialog.vue';
import { activeDialog, finishDialog } from '../dialog';
import ModalDialog from './components/ModalDialog.vue';
import HeadBar from './components/HeadBar.vue';
import useFileStore from './stores/file';

const files = useFileStore();
const checkOnStartup = useUpdateHost(() => {
  if (files.isEdit) return '请先保存当前笔记，再到「设置 → 关于」继续更新。';
  if (files.busy || files.importing || exporting.value || activeDialog.value) {
    return '请等待当前文件操作完成后再试。';
  }
  return '';
});
watch(() => preferences.startPanel, view => {
  sidebar.value = view !== 'hidden';
  panel.value = view === 'outline' ? 'outline' : 'files';
  fileView.value = view === 'tree' ? 'tree' : 'list';
}, { immediate: true });
const unlisten = getCurrentWindow().onCloseRequested(async event => {
  if (activeDialog.value) {
    event.preventDefault();
    finishDialog(false);
    return;
  }
  if (updateState.visible) {
    event.preventDefault();
    updateAction('dismiss');
    return;
  }
  if (files.busy || !await files.canDiscard()) event.preventDefault();
});

function updateDirectory(event: StorageEvent) {
  if (event.key === 'defaultDirectory') void files.openDefault();
}

onMounted(() => {
  window.addEventListener('storage', updateDirectory);
  void files.restore().then(checkOnStartup);
});
onUnmounted(() => {
  window.removeEventListener('storage', updateDirectory);
  void unlisten.then(stop => stop());
});
</script>

<style scoped>
.app {
  height: calc(100vh - var(--jxt-head-bar-title-height));
  width: 100vw;
  display: flex;
  align-items: flex-start;
}
</style>
