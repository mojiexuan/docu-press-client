<template>
  <div v-if="menus.length" ref="menu" class="content-menu" role="menu"
    :style="{ left: left + 'px', top: top + 'px' }"
    @contextmenu.prevent @keydown="onKey">
    <template v-for="item in menus" :key="item.label">
      <hr v-if="item.divider" role="separator">
      <button type="button" :role="item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'"
        :aria-checked="item.checked" tabindex="-1" @click="choose(item)">
        {{ item.label }}<Check v-if="item.checked" :size="14" />
        <kbd v-else-if="item.keyboard">{{ item.keyboard.join('+') }}</kbd>
      </button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { Check } from '@lucide/vue';
import { nextTick, onMounted, onUnmounted, ref, shallowRef, useTemplateRef } from 'vue';
import type { ContentMenuOptionType, Menu } from '../../types/global';

const menu = useTemplateRef('menu');
const menus = shallowRef<Menu[]>([]);
const left = ref(0);
const top = ref(0);
let origin: HTMLElement | null = null;

async function showContentMenu(options: ContentMenuOptionType) {
  origin = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  menus.value = options.menus;
  await nextTick();
  const el = menu.value;
  if (!el) return;
  const x = options.above ? options.x - el.offsetWidth : options.x;
  const y = options.above ? options.y - el.offsetHeight : options.y;
  left.value = Math.max(4, Math.min(x, window.innerWidth - el.offsetWidth - 4));
  top.value = Math.max(4, Math.min(y, window.innerHeight - el.offsetHeight - 4));
  el.querySelector('button')?.focus({ preventScroll: true });
}

function hide() {
  menus.value = [];
}

function choose(item: Menu) {
  hide();
  origin?.focus({ preventScroll: true });
  item.click?.();
}

function onKey(event: KeyboardEvent) {
  const buttons = Array.from(menu.value!.querySelectorAll('button'));
  const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    const step = event.key === 'ArrowDown' ? 1 : -1;
    buttons[(i + step + buttons.length) % buttons.length].focus();
  } else if (event.key === 'Escape' || event.key === 'Tab') {
    hide();
    origin?.focus({ preventScroll: true });
  } else return;
  event.preventDefault();
}

function outside(event: PointerEvent) {
  if (menu.value && !menu.value.contains(event.target as Node)) hide();
}

defineExpose({ showContentMenu });
onMounted(() => {
  window.addEventListener('pointerdown', outside, true);
  window.addEventListener('blur', hide);
  window.addEventListener('resize', hide);
});
onUnmounted(() => {
  window.removeEventListener('pointerdown', outside, true);
  window.removeEventListener('blur', hide);
  window.removeEventListener('resize', hide);
});
</script>

<style scoped>
.content-menu {
  position: fixed;
  min-width: 202px;
  width: max-content;
  max-height: calc(100vh - 8px);
  overflow: auto;
  padding: 4px;
  border: 1px solid #00000016;
  border-radius: 6px;
  background: white;
  box-shadow: 0 5px 18px #0000001a, 0 2px 6px #00000014;
  z-index: var(--jxt-z-index-999);
  user-select: none;
}
button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 22px;
  width: 100%;
  padding: 6px 12px;
  border-radius: 4px;
  color: #333;
  font-size: 13px;
  line-height: 19px;
}
button:hover, button:focus-visible { background: #eeeeef; }
hr { border: 0; height: 1px; margin: 4px; background: #e4e4e5; }
kbd { color: #737379; font: inherit; }
</style>
