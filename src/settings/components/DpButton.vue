<template>
  <button
    class="dp-button"
    :class="{ 'dp-button-plain': plain, 'dp-button-medium': size === 'medium', 'dp-button-small': size === 'small', 'dp-button-mini': size === 'mini' }"
    :type="type"
    :disabled="disabled"
    @click="handleClick"
  >
    <slot></slot>
  </button>
</template>

<script setup lang="ts">
import { PropType } from 'vue';

const props = defineProps({
  size: {
    type: String as PropType<'medium' | 'small' | 'mini'>,
  },
  type: {
    type: String as PropType<'reset' | 'submit' | 'button'>,
    default: 'button',
  },
  plain: {
    type: Boolean,
    default: false,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
  onClick: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    type: Function as PropType<(...args: any[]) => void>,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    default: (...args: any[]) => {
      console.log(args);
    },
  },
  stopClick: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    type: Function as PropType<(...args: any[]) => void>,
  },
});

function handleClick(e: MouseEvent) {
  if (props.disabled) {
    return;
  }
  props.onClick(e);
  if (props.stopClick) {
    props.stopClick(e);
    e.stopPropagation();
    e.preventDefault();
  }
}
</script>

<style scoped>
.dp-button {
  padding: 12px 20px;
  font-size: 14px;
  line-height: 1;
  color: var(--jxt-ffffff-color);
  border-radius: 4px;
  background-color: var(--jxt-button-2-main);
  border: 1px solid var(--jxt-button-2-main);
}

.dp-button-medium {
  font-size: 14px;
  padding: 10px 20px;
  border-radius: 4px;
}

.dp-button-small {
  font-size: 12px;
  padding: 9px 15px;
  border-radius: 3px;
}

.dp-button-mini {
  font-size: 12px;
  padding: 7px 15px;
  border-radius: 3px;
}

.dp-button:not(:disabled):hover {
  background-color: var(--jxt-button-2-hover);
  border: 1px solid var(--jxt-button-2-hover);
  color: var(--jxt-ffffff-color);
}

.dp-button:not(:disabled):active {
  background-color: var(--jxt-button-2-active);
  border: 1px solid var(--jxt-button-2-active);
  color: var(--jxt-ffffff-color);
}

.dp-button-plain {
  background-color: transparent;
  border: 1px solid var(--jxt-button-2-main);
  color: var(--jxt-button-2-main);
}

.dp-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
