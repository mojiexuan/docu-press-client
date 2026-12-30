<template>
  <dialog ref="panel" aria-labelledby="update-title" aria-describedby="update-message"
    @cancel.prevent="dismiss" @click.self="dismiss" @keydown.stop="onKey">
    <div v-if="shown" class="surface" :class="state.phase">
      <div class="symbol" aria-hidden="true">
        <component :is="icon" :size="21" :stroke-width="1.8" />
      </div>
      <div class="content" role="status">
        <h2 id="update-title" tabindex="-1">{{ title }}</h2>
        <p id="update-message">{{ message }}</p>
      </div>
      <button v-if="!busy" class="close" type="button" aria-label="关闭" @click="dismiss">
        <X :size="16" aria-hidden="true" />
      </button>
      <template v-if="state.phase === 'available'">
        <div v-if="state.notes" class="notes" tabindex="0" role="region" aria-label="更新说明">
          <p dir="auto">{{ state.notes }}</p>
        </div>
        <p v-if="!state.canInstall" class="detail">{{ state.message || '当前版本仅支持检查更新。' }}</p>
      </template>
      <div v-if="busy" class="progress">
        <progress max="100" :value="percent" :aria-label="title" />
        <div v-if="state.phase === 'downloading'" class="amount">
          <span>{{ size(state.received) }}<template v-if="state.total"> / {{ size(state.total) }}</template></span>
          <span v-if="percent !== undefined">{{ percent }}%</span>
        </div>
      </div>
      <div v-else class="actions">
        <template v-if="state.phase === 'available'">
          <button type="button" class="skip" @click="updateAction('skip')">跳过此版本</button>
          <button type="button" class="cancel" autofocus @click="dismiss">稍后</button>
          <button v-if="state.downloadUrl && !state.canInstall" type="button" class="primary"
            @click="updateAction('download')">下载安装包</button>
          <button v-else type="button" class="primary" :disabled="!state.canInstall"
            @click="updateAction('install')">立即更新</button>
        </template>
        <template v-else-if="state.phase === 'installed'">
          <button type="button" class="cancel" autofocus @click="dismiss">稍后</button>
          <button type="button" class="primary" @click="updateAction('restart')">立即重启</button>
        </template>
        <template v-else-if="state.phase === 'error'">
          <button type="button" class="cancel" @click="dismiss">取消</button>
          <button type="button" class="primary" autofocus @click="updateAction('check')">重试</button>
        </template>
        <button v-else type="button" class="primary" autofocus @click="dismiss">知道了</button>
      </div>
    </div>
  </dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue';
import { CircleAlert, CircleCheck, CloudDownload, Download, PackageOpen, X } from '@lucide/vue';
import { updateAction, updateState as state } from '../../updates';

const panel = useTemplateRef('panel');
const shown = computed(() => state.visible && state.phase !== 'idle' && state.phase !== 'checking');
const busy = computed(() => state.phase === 'downloading' || state.phase === 'installing');
const percent = computed(() => state.phase === 'downloading' && state.total
  ? Math.min(100, Math.floor(state.received * 100 / state.total)) : undefined);

const icon = computed(() => {
  switch (state.phase) {
    case 'current': case 'installed': return CircleCheck;
    case 'error': case 'blocked': return CircleAlert;
    case 'installing': return PackageOpen;
    case 'downloading': return Download;
    default: return CloudDownload;
  }
});
const title = computed(() => {
  switch (state.phase) {
    case 'available': return '发现新版本';
    case 'downloading': return '正在下载更新';
    case 'installing': return '正在安装更新';
    case 'installed': return '更新已安装';
    case 'current': return '已是最新版本';
    case 'blocked': return '暂时无法更新';
    case 'error': return state.version ? '更新失败' : '检查更新失败';
    default: return '';
  }
});
const message = computed(() => {
  const current = `${state.currentVersion} (${state.currentCode})`;
  const target = `${state.version} (${state.code})`;
  switch (state.phase) {
    case 'available': return `DocuPress ${target} · 当前 ${current}`;
    case 'current': return `DocuPress ${current}`;
    case 'downloading': case 'installing': return `DocuPress ${target}`;
    case 'installed': return `重启后即可使用 DocuPress ${target}。`;
    default: return state.message;
  }
});

function size(bytes: number) {
  return bytes < 1048576 ? Math.floor(bytes / 1024) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB';
}
function dismiss() {
  if (!busy.value) updateAction('dismiss');
}
function sync() {
  const element = panel.value;
  if (!element) return;
  if (!shown.value) {
    element.close();
    return;
  }
  if (!element.open) element.showModal();
  element.querySelector<HTMLElement>(busy.value ? 'h2' : '[autofocus]')?.focus({ preventScroll: true });
}
function onKey(event: KeyboardEvent) {
  if (event.isComposing) return;
  if (event.repeat && ['Enter', ' ', 'Escape'].includes(event.key)) event.preventDefault();
  if (event.key !== 'Tab') return;
  const items = panel.value!.querySelectorAll<HTMLElement>('button:enabled, [tabindex="0"]');
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || document.activeElement === (event.shiftKey ? first : last)) {
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  }
}

onMounted(sync);
watch([shown, () => state.phase], sync, { flush: 'post' });
onBeforeUnmount(() => panel.value?.close());
</script>

<style scoped>
dialog {
  width: min(432px, calc(100vw - 44px));
  max-height: calc(100vh - 44px);
  margin: auto;
  padding: 0;
  border: 0;
  border-radius: 13px;
  color: #252524;
  background: #fff;
  box-shadow: 0 0 0 1px #2415080d, 0 20px 58px #2316072b, 0 3px 10px #23160712;
  font: 14px/1.55 "Segoe UI", "Microsoft YaHei UI", sans-serif;
  user-select: none;
}
dialog::backdrop { background: rgb(25 24 21 / 24%); }
.surface {
  --action: #be4215;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: 16px 14px;
  padding: 23px 22px 19px;
}
.symbol {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 11px;
  background: #fff0e9;
  color: var(--action);
}
.error .symbol { background: #fff0ed; color: #c33d2d; }
.content { padding-right: 15px; }
h2 { margin-bottom: 3px; font-size: 16px; font-weight: 600; line-height: 1.45; color: inherit; outline: none; }
p { color: #5d5b59; user-select: text; overflow-wrap: anywhere; white-space: pre-wrap; }
.notes, .detail, .actions, .progress { grid-column: 1 / -1; }
.notes {
  max-height: min(32vh, 196px);
  overflow: auto;
  overscroll-behavior: contain;
  background: #f8f8f6;
  padding: 12px 14px;
  border-radius: 8px;
  line-height: 1.65;
}
.notes p { color: #484845; }
.detail, .amount { font-size: 13px; color: #70706c; }
progress { display: block; width: 100%; height: 10px; accent-color: var(--action); }
.amount { display: flex; justify-content: space-between; margin-top: 5px; font-variant-numeric: tabular-nums; }
button { color: inherit; font: inherit; line-height: 1; border-radius: 7px; }
button:focus-visible, .notes:focus-visible { outline: 2px solid #e57549; outline-offset: 2px; }
.close {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  color: #777572;
}
.close:hover, .skip:hover { color: #292827; background: #f2f1ef; }
.actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; margin-top: 4px; }
.actions button { min-width: 76px; min-height: 34px; padding: 0 15px; font-size: 13px; }
.actions .skip { color: #70706c; margin-right: auto; margin-left: -8px; padding-inline: 8px; }
.cancel { border: 1px solid #dad9d5; }
.cancel:hover { background: #f7f6f4; }
.primary { color: #fff; background: var(--action); font-weight: 500; }
.primary:enabled:hover { background: #a83a11; }
.primary:disabled { opacity: .45; cursor: default; }
.actions button:enabled:active { filter: brightness(.94); }
@media (prefers-reduced-motion: no-preference) {
  dialog[open] { animation: reveal 120ms ease-out; }
  button { transition: background 100ms; }
}
@keyframes reveal {
  from { opacity: 0; transform: translateY(3px) scale(.99); }
}
</style>
