<template>
  <section>
    <h1>关于</h1>
    <div class="brand">
      <img src="../../assets/favicon.ico" width="56" height="56" alt="" />
      <div>
        <strong>DocuPress</strong>
        <p>Markdown 笔记编辑器</p>
      </div>
    </div>
    <h2>软件更新</h2>
    <div class="group">
      <div class="setting">
        <span>应用版本 <span class="version">{{ appVersion }} ({{ code }})</span></span>
        <button type="button" class="control action check" :disabled="busy"
          :aria-busy="busy" aria-live="polite" @click="updateAction('check')">
          <LoaderCircle v-if="busy" :size="14" aria-hidden="true" />
          {{ busy ? (updateState.phase === 'checking' ? '检查中…' : '更新中…') : '检查更新' }}
        </button>
      </div>
      <PreferenceSwitch v-model="preferences.autoCheckUpdates">启动时自动检查更新</PreferenceSwitch>
    </div>
    <h2>组件版本</h2>
    <dl class="group">
      <div><dt>渲染引擎</dt><dd>markdown-it-docu-press {{ engineVersion }}</dd></div>
      <div><dt>桌面框架</dt><dd>Tauri {{ tauriVersion }}</dd></div>
      <div><dt>界面框架</dt><dd>Vue {{ vueVersion }}</dd></div>
    </dl>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, version as vueVersion } from 'vue';
import { LoaderCircle } from '@lucide/vue';
import { getTauriVersion } from '@tauri-apps/api/app';
import { isTauri } from '@tauri-apps/api/core';
import { code, version as appVersion } from '../../../package.json';
import { version as engineVersion } from 'markdown-it-docu-press/package.json';
import { preferences } from '../../preferences';
import { updateAction, updateState } from '../../updates';
import PreferenceSwitch from '../components/PreferenceSwitch.vue';

const tauriVersion = ref('');
const busy = computed(() => (updateState.phase === 'checking' && updateState.manualCheck)
  || ['downloading', 'installing'].includes(updateState.phase));
onMounted(async () => {
  if (!isTauri()) return;
  tauriVersion.value = await getTauriVersion().catch(() => '');
});
</script>

<style scoped>
.brand {
  display: flex;
  align-items: center;
  gap: 15px;
}

strong {
  font-size: 23px;
  line-height: 1.3;
  font-weight: 600;
  letter-spacing: -0.4px;
}

p {
  margin-top: 3px;
  font-size: 13px;
  color: var(--muted);
}

.version { margin-inline-start: 6px; }
.check {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 96px;
  flex: none;
}
@media (prefers-reduced-motion: no-preference) {
  .check svg { animation: spin 1s linear infinite; }
}
@keyframes spin {
  to { transform: rotate(1turn); }
}
dl > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 44px;
}

dt { flex: none; }
dd, .version {
  text-align: right;
  font-size: 13px;
  color: var(--muted);
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
  user-select: text;
}
</style>
