<template>
  <dialog ref="panel" class="dialog" aria-labelledby="dialog-title" aria-describedby="dialog-body"
    @cancel.prevent="finishDialog(false)" @click.self="finishDialog(false)" @keydown.stop="onKey">
    <div v-if="activeDialog" class="surface" :class="activeDialog.kind">
      <div class="symbol" aria-hidden="true">
        <component :is="icons[activeDialog.kind]" :size="21" :stroke-width="1.8" />
      </div>
      <div class="content">
        <h2 id="dialog-title">{{ activeDialog.title }}</h2>
        <div id="dialog-body" ref="body" class="copy">
          <p dir="auto">{{ activeDialog.message }}</p>
          <p v-if="activeDialog.detail" class="detail">{{ activeDialog.detail }}</p>
        </div>
      </div>
      <button class="close" type="button" aria-label="关闭" @click="finishDialog(false)">
        <X :size="16" aria-hidden="true" />
      </button>
      <div class="actions">
        <button v-if="activeDialog.action" type="button" class="cancel" autofocus
          @click="finishDialog(false)">取消</button>
        <button type="button" class="primary" :autofocus="!activeDialog.action"
          @click="finishDialog(true)">{{ activeDialog.action || '确定' }}</button>
      </div>
    </div>
  </dialog>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue';
import { CircleAlert, ExternalLink, FilePenLine, FileWarning, Info, Trash2, X } from '@lucide/vue';
import { activeDialog, cancelDialogs, finishDialog } from '../../dialog';

const icons = {
  trash: Trash2, discard: FilePenLine, overwrite: FileWarning,
  link: ExternalLink, error: CircleAlert, info: Info,
};
const panel = useTemplateRef('panel');
const body = useTemplateRef('body');

function sync() {
  const element = panel.value;
  if (!element) return;
  if (!activeDialog.value) {
    element.close();
    return;
  }
  // 浏览器将其余界面置为 inert，关闭时自动把焦点还给此前的编辑器或文件项。
  if (!element.open) element.showModal();
  if (body.value) body.value.scrollTop = 0;
  element.querySelector<HTMLButtonElement>('[autofocus]')?.focus({ preventScroll: true });
}

function onKey(event: KeyboardEvent) {
  if (event.isComposing) return;
  if (event.repeat && ['Enter', ' ', 'Escape'].includes(event.key)) event.preventDefault();
  if (event.key !== 'Tab') return;
  const buttons = panel.value!.querySelectorAll('button');
  const first = buttons[0];
  const last = buttons[buttons.length - 1];
  if (document.activeElement === (event.shiftKey ? first : last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

onMounted(sync);
watch(activeDialog, sync, { flush: 'post' });
onBeforeUnmount(() => {
  panel.value?.close();
  cancelDialogs();
});
</script>

<style scoped>
.dialog {
  width: min(408px, calc(100vw - 44px));
  max-height: calc(100vh - 44px);
  margin: auto;
  border: 0;
  padding: 0;
  border-radius: 13px;
  color: #252524;
  background: #fff;
  box-shadow: 0 0 0 1px #2415080d, 0 20px 58px #2316072b, 0 3px 10px #23160712;
  font: 14px/1.55 "Segoe UI", "Microsoft YaHei UI", sans-serif;
  user-select: none;
}
.dialog::backdrop { background: rgb(25 24 21 / 24%); }
.surface {
  --action: #be4215;
  --action-hover: #a83a11;
  --tint: #fff0e9;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: 22px 14px;
  padding: 23px 22px 19px;
}
.trash, .discard, .overwrite, .error {
  --action: #c33d2d;
  --action-hover: #a82e22;
  --tint: #fff0ed;
}
.symbol {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  background: var(--tint);
  border-radius: 11px;
  color: var(--action);
}
h2 {
  margin: 1px 22px 6px 0;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.45;
}
.copy {
  max-height: min(45vh, 260px);
  overflow: auto;
  overscroll-behavior: contain;
  color: #5d5b59;
  user-select: text;
}
.copy p { overflow-wrap: anywhere; white-space: pre-wrap; }
.detail { margin-top: 5px; font-size: 13px; color: #74716f; }
button {
  color: inherit;
  font: inherit;
  line-height: 1;
  border-radius: 7px;
}
button:focus-visible { outline: 2px solid #e57549; outline-offset: 2px; }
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
.close:hover { color: #292827; background: #f2f1ef; }
.actions {
  grid-column: 1 / -1;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}
.actions button { min-width: 76px; min-height: 34px; padding: 0 15px; font-size: 13px; }
.cancel { border: 1px solid #dad9d5; }
.cancel:hover { background: #f7f6f4; }
.primary { color: #fff; background: var(--action); font-weight: 500; }
.primary:hover { background: var(--action-hover); }
.actions button:active { filter: brightness(.94); }
@media (prefers-reduced-motion: no-preference) {
  .dialog[open] { animation: reveal 120ms ease-out; }
  button { transition: background 100ms; }
}
@keyframes reveal {
  from { opacity: 0; transform: translateY(3px) scale(.99); }
}
</style>
