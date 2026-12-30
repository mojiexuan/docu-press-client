<template>
  <section>
    <h1>通用</h1>
    <div class="group-heading">
      <h2>文件存储</h2>
      <button v-if="custom" class="quiet" :disabled="busy" @click="changeDirectory(true)">
        <RotateCcw :size="13" />恢复默认位置
      </button>
    </div>
    <div class="group">
      <div class="setting location">
        <FolderOpen :size="21" :stroke-width="1.7" aria-hidden="true" />
        <div>
          <span>默认笔记文件夹</span>
          <p v-if="directory || !error" class="path">{{ directory || '正在读取…' }}</p>
          <p v-if="error" role="alert">{{ error }}</p>
        </div>
        <button class="control action" :disabled="busy" @click="changeDirectory(false)">更改…</button>
      </div>
      <PreferenceSelect label="新建笔记的扩展名" v-model="p.extension" :options="extensions" />
      <div class="setting">
        <span>图片保存位置</span>
        <code>./assets/</code>
      </div>
    </div>
    <h2>启动</h2>
    <div class="group">
      <PreferenceSwitch v-model="p.restoreLast" aria-description="仅限默认笔记文件夹内的笔记">
        重新打开上次的笔记
      </PreferenceSwitch>
      <PreferenceSelect label="初始侧边栏" v-model="p.startPanel" :options="startPanels" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { open } from '@tauri-apps/plugin-dialog';
import { FolderOpen, RotateCcw } from '@lucide/vue';
import { showError } from '../../dialog';
import { storageDirectory } from '../../storage';
import { preferences as p } from '../../preferences';
import PreferenceSelect from '../components/PreferenceSelect.vue';
import PreferenceSwitch from '../components/PreferenceSwitch.vue';

const extensions = [
  { value: '.md', label: '.md' },
  { value: '.markdown', label: '.markdown' },
] as const;
const startPanels = [
  { value: 'list', label: '文件列表' },
  { value: 'tree', label: '文件树' },
  { value: 'outline', label: '大纲' },
  { value: 'hidden', label: '隐藏' },
] as const;

const directory = ref('');
const custom = ref(false);
const busy = ref(false);
const error = ref('');

async function loadDirectory() {
  try {
    directory.value = await storageDirectory();
    custom.value = !!localStorage.getItem('defaultDirectory')?.trim();
    error.value = '';
  } catch {
    error.value = '无法读取文件夹，请重新选择';
  }
}

async function changeDirectory(reset: boolean) {
  busy.value = true;
  try {
    if (reset) localStorage.removeItem('defaultDirectory');
    else {
      const path = await open({
        title: '选择新笔记的默认文件夹（不移动已有文件）', defaultPath: directory.value || undefined, directory: true, recursive: true,
      });
      if (!path) return;
      localStorage.setItem('defaultDirectory', path);
    }
    await loadDirectory();
  } catch (reason) {
    await showError('无法更改默认文件夹', reason);
  } finally {
    busy.value = false;
  }
}

function onStorage(event: StorageEvent) {
  if (event.key === 'defaultDirectory' || event.key === null) void loadDirectory();
}
onMounted(() => {
  void loadDirectory();
  window.addEventListener('storage', onStorage);
});
onUnmounted(() => window.removeEventListener('storage', onStorage));
</script>

<style scoped>
.location { gap: 12px; padding-block: 15px; }
.location > svg { color: var(--accent); flex: none; }
.location > div { flex: 1; min-width: 0; }
.path {
  font-size: 13px;
  margin-top: 2px;
  color: var(--muted);
  overflow-wrap: anywhere;
  user-select: text;
}
code {
  color: var(--text);
  font: 13px "Cascadia Mono", Consolas, monospace;
  user-select: text;
}
@media (max-height: 480px) {
  .location { padding-block: 9px; }
}
</style>
