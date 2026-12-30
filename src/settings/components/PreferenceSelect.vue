<template>
  <div class="setting">
    <label :id="labelId" :for="id">{{ label }}</label>
    <button ref="control" :id="id" class="control select-control" type="button" role="combobox"
      :aria-labelledby="labelId" aria-haspopup="listbox" :aria-expanded="open"
      :aria-controls="open ? listId : undefined"
      :aria-activedescendant="open ? listId + '-' + active : undefined"
      @click="toggle" @keydown="onKey" @blur="close">
      <span>{{ options[selected]?.label }}</span>
      <ChevronDown :size="15" aria-hidden="true" />
    </button>
    <Teleport to="body">
      <div v-if="open" :id="listId" ref="menu" class="select-menu" role="listbox"
        :aria-labelledby="labelId" @mousedown.prevent>
        <div v-for="(option, i) in options" :id="listId + '-' + i" :key="option.value"
          class="select-option" :class="{ active: i === active }" role="option"
          :aria-selected="i === selected" @pointermove="active = i" @click="choose(i)">
          <span :style="{ fontFamily: option.fontFamily }">{{ option.label }}</span>
          <Check v-if="i === selected" :size="15" :stroke-width="2.2" aria-hidden="true" />
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts" generic="T extends string | number">
import { computed, nextTick, onBeforeUnmount, ref, useId, useTemplateRef } from 'vue';
import { Check, ChevronDown } from '@lucide/vue';
import { menuPosition } from './menuPosition';

const props = defineProps<{
  label: string;
  options: readonly { value: T; label: string; fontFamily?: string }[];
}>();
const model = defineModel<T>({ required: true });
const id = useId();
const labelId = id + '-label';
const listId = id + '-list';
const control = useTemplateRef<HTMLButtonElement>('control');
const menu = useTemplateRef<HTMLElement>('menu');
const open = ref(false);
const selected = computed(() => props.options.findIndex(item => item.value === model.value));
const active = ref(0);

function place() {
  const box = menu.value;
  if (!control.value || !box) return;
  const anchor = control.value.getBoundingClientRect();
  const pos = menuPosition(anchor, box.scrollHeight + box.offsetHeight - box.clientHeight,
    window.innerWidth, window.innerHeight);
  Object.assign(box.style, {
    left: pos.left + 'px', top: pos.top + 'px', width: pos.width + 'px', maxHeight: pos.height + 'px',
  });
  box.style.visibility = 'visible';
  reveal();
}

function reveal() {
  const el = menu.value?.children[active.value];
  el?.scrollIntoView({ block: 'nearest' });
}

function outside(event: Event) {
  if (!menu.value?.contains(event.target as Node) && !control.value?.contains(event.target as Node)) close();
}

function show(index = selected.value) {
  if (open.value || !props.options.length) return;
  control.value?.focus({ preventScroll: true });
  active.value = Math.max(0, index);
  open.value = true;
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('scroll', outside, true);
  window.addEventListener('resize', place);
  window.addEventListener('blur', close);
  void nextTick(place);
}

function close() {
  if (!open.value) return;
  open.value = false;
  document.removeEventListener('pointerdown', outside, true);
  document.removeEventListener('scroll', outside, true);
  window.removeEventListener('resize', place);
  window.removeEventListener('blur', close);
}
onBeforeUnmount(close);

function toggle() {
  if (open.value) close();
  else show();
}

function choose(index: number) {
  const option = props.options[index];
  if (!option) return;
  model.value = option.value;
  close();
  control.value?.focus({ preventScroll: true });
}

function onKey(event: KeyboardEvent) {
  if (event.isComposing || event.ctrlKey || event.metaKey) return;
  const last = props.options.length - 1;
  switch (event.key) {
    case 'Tab':
      close();
      return;
    case 'Escape':
      if (!open.value) return;
      close();
      break;
    case 'Enter':
    case ' ':
      if (!event.repeat) {
        if (open.value) choose(active.value);
        else show();
      }
      break;
    case 'ArrowDown':
    case 'ArrowUp':
      if (event.altKey && event.key === 'ArrowUp') close();
      else if (!open.value) show();
      else active.value = Math.min(last, Math.max(0, active.value + (event.key === 'ArrowDown' ? 1 : -1)));
      break;
    case 'Home':
    case 'End':
      show();
      active.value = event.key === 'Home' ? 0 : last;
      break;
    default: return;
  }
  event.preventDefault();
  event.stopPropagation();
  if (open.value) reveal();
}
</script>

<style scoped>
.select-control {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex: none;
  width: var(--picker-width);
  gap: 8px;
  padding: 0 9px 0 11px;
  text-align: left;
}
.select-control svg { color: var(--muted); flex: none; }
.select-control[aria-expanded="true"] svg { transform: rotate(180deg); color: var(--accent); }
.select-menu {
  position: fixed;
  visibility: hidden;
  z-index: 20;
  width: var(--picker-width);
  padding: 4px;
  overflow-y: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--line);
  border-radius: var(--radius-panel);
  background: var(--canvas);
  box-shadow: 0 8px 24px #25211a14, 0 2px 5px #25211a0a;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  user-select: none;
}
.select-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 5px;
  padding: 0 8px;
  height: 32px;
  border-radius: var(--radius-control);
  cursor: pointer;
}
.select-option + .select-option { margin-top: 2px; }
.select-option.active { background: var(--hover); }
.select-option[aria-selected="true"] { color: var(--accent-ink); font-weight: 500; }
.select-option[aria-selected="true"].active { background: var(--accent-soft); }
.select-option svg { color: var(--accent); flex: none; }
.select-control span, .select-option span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
@media (prefers-reduced-motion: no-preference) {
  .select-control svg { transition: transform 140ms ease-out; }
  .select-menu { animation: appear 110ms ease-out; }
}
@keyframes appear { from { opacity: 0; } to { opacity: 1; } }
@media (forced-colors: active) {
  .select-control:focus-visible, .select-option.active { outline: 2px solid Highlight; outline-offset: -2px; }
}
</style>
