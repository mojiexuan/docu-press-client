<template>
  <ModalDialog />
  <UpdateDialog v-if="!activeDialog" />
  <div class="settings">
    <aside>
      <div class="brand" data-tauri-drag-region>
        <img src="../assets/favicon.ico" width="20" height="20" alt="">设置
      </div>
      <nav aria-label="设置分类">
        <RouterLink v-for="item in sections" :key="item.path" :to="item.path">
          <component :is="item.icon" :size="17" :stroke-width="1.7" />{{ item.title }}
        </RouterLink>
      </nav>
    </aside>
    <div class="pane">
      <HeadBar />
      <main ref="content">
        <RouterView />
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { activeDialog, finishDialog } from '../dialog';
import { updateAction, updateState, useUpdateClient } from '../updates';
import UpdateDialog from '../app/components/UpdateDialog.vue';
import { RouterLink, RouterView, useRoute } from 'vue-router';
import { Info, Keyboard, PanelLeft, SlidersHorizontal, SquarePen } from '@lucide/vue';
import ModalDialog from '../app/components/ModalDialog.vue';
import HeadBar from './components/HeadBar.vue';
import './settings.css';

useUpdateClient();
const unlisten = getCurrentWindow().onCloseRequested(event => {
  if (activeDialog.value) {
    event.preventDefault();
    finishDialog(false);
  } else if (updateState.visible) {
    event.preventDefault();
    updateAction('dismiss');
  }
});
onUnmounted(() => void unlisten.then(stop => stop()));

const sections = [
  { path: '/common', title: '通用', icon: SlidersHorizontal },
  { path: '/editor', title: '编辑器', icon: SquarePen },
  { path: '/sidebar', title: '侧边栏', icon: PanelLeft },
  { path: '/shortcuts', title: '快捷键', icon: Keyboard },
  { path: '/about', title: '关于', icon: Info },
];
const route = useRoute();
const content = ref<HTMLElement>();
watch(() => route.path, () => { content.value?.scrollTo(0, 0); });
</script>

<style scoped>
.settings {
  user-select: none;
  display: grid;
  height: 100vh;
  grid-template-columns: clamp(144px, 22vw, 188px) minmax(0, 1fr);
}
aside {
  display: flex;
  flex-direction: column;
  background: var(--soft);
  border-right: 1px solid var(--line);
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-left: 22px;
  height: 66px;
  font-weight: 600;
  font-size: 16px;
}
.brand img { pointer-events: none; }
nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 0 11px 14px;
  flex: 1;
}
nav a {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 13px;
  min-height: 38px;
  border-radius: var(--radius-control);
  color: var(--text);
  text-decoration: none;
}
nav a:last-child { margin-top: auto; }
nav a:hover { background: var(--hover); }
nav a[aria-current="page"] {
  color: var(--accent-ink);
  background: var(--accent-soft);
  font-weight: 600;
}
nav a[aria-current="page"] svg { color: var(--accent); }
@media (prefers-reduced-motion: no-preference) {
  nav a { transition: color 120ms, background-color 120ms; }
}
.pane { display: flex; min-width: 0; min-height: 0; flex-direction: column; }
main {
  flex: 1;
  min-height: 0;
  padding: 2px clamp(22px, 4.5vw, 48px) 24px;
  overflow: auto;
}
@media (max-height: 480px) {
  main { padding-bottom: 12px; }
}
</style>
