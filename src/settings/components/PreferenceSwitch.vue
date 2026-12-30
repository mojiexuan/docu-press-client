<template>
  <button type="button" class="setting toggle" role="switch" :aria-checked="enabled" @click="enabled = !enabled">
    <slot />
    <span aria-hidden="true" />
  </button>
</template>

<script setup lang="ts">
// 直接展示生效值。写入失败时，开关与回退后的偏好保持一致。
const enabled = defineModel<boolean>({ required: true });
</script>

<style scoped>
.toggle {
  width: 100%;
  text-align: left;
}
.toggle:focus-visible { outline: none; }
.toggle:focus-visible span { outline: 2px solid var(--focus); outline-offset: 2px; }
span {
  width: 34px;
  height: 20px;
  padding: 3px;
  flex: none;
  border-radius: 999px;
  background: #999b98;
}
span::after {
  display: block;
  width: 14px;
  height: 14px;
  background: var(--canvas);
  border-radius: 50%;
  content: "";
  box-shadow: 0 1px 2px #0002;
}
[aria-checked="true"] span { background: var(--accent); }
[aria-checked="true"] span::after { transform: translateX(14px); }
@media (prefers-reduced-motion: no-preference) {
  span { transition: background-color 120ms; }
  span::after { transition: transform 140ms ease; }
}
@media (forced-colors: active) {
  span { forced-color-adjust: none; background: ButtonText; }
  span::after { background: ButtonFace; }
  [aria-checked="true"] span { background: Highlight; }
  [aria-checked="true"] span::after { background: HighlightText; }
  .toggle:focus-visible span { outline-color: Highlight; }
}
</style>
