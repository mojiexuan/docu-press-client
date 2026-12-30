<template>
  <span ref="summary" class="summary">
    <strong class="text-overflow-ellipsis-1" :title="path">{{ location.title }}</strong>
    <span v-if="date || excerpt" class="excerpt text-overflow-ellipsis-2">
      <time v-if="date" :title="noteDate(modified)">{{ date }}</time>{{ excerpt }}
    </span>
    <span v-if="showFolder && location.folder" class="location">
      <Folder :size="12" /><span class="text-overflow-ellipsis-1">{{ location.folder }}</span>
    </span>
  </span>
</template>

<script setup lang="ts">
import { preferences } from '../../preferences';
import { Folder } from '@lucide/vue';
import { invoke } from '@tauri-apps/api/core';
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { noteDate, noteExcerpt, noteLocation, observeNote, shortDate } from './noteSummary';

const props = defineProps<{ path: string; root: string; modified: number; text?: string; showFolder?: boolean }>();
const summary = useTemplateRef('summary');
const location = computed(() => noteLocation(props.path, props.root));
const date = computed(() => preferences.showDate ? shortDate(props.modified) : '');
const visible = ref(false);
const preview = ref<string>();
const head = computed(() => props.text?.slice(0, 1536));
const excerpt = computed(() => !preferences.showExcerpt ? '' : head.value === undefined
  ? preview.value : noteExcerpt(head.value, location.value.title));

let stop: (() => void) | undefined;
onMounted(() => {
  stop = observeNote(summary.value!, shown => { visible.value = shown; });
});
onBeforeUnmount(() => stop?.());

// 正在编辑的笔记始终使用实时正文，切换文档、更新或卸载时丢弃旧请求的结果。
const file = computed(() => preferences.showExcerpt && props.text === undefined
  ? { root: props.root, path: props.path, modified: props.modified } : undefined);
watch([file, visible], async ([entry, shown], [previous], onCleanup) => {
  if (entry !== previous) preview.value = undefined;
  if (!entry || !shown || preview.value !== undefined) return;
  let stale = false;
  onCleanup(() => { stale = true; });
  const { root, path } = entry;
  try {
    const text = await invoke<string>('note_preview', { root, path });
    if (!stale) preview.value = noteExcerpt(text, location.value.title);
  } catch {
    if (!stale) preview.value = '';
  }
});
</script>

<style scoped>
.summary { display: block; width: 100%; min-width: 0; text-align: left; }
strong {
  display: block;
  line-height: 21px;
  font-size: 14px;
  font-weight: 600;
  color: #303034;
}
.excerpt {
  margin-top: 4px;
  color: #69696d;
  font-size: 12.5px;
  line-height: 19px;
  white-space: normal;
  overflow-wrap: anywhere;
}
time {
  display: inline-block;
  color: #808085;
  font-size: 12px;
  white-space: nowrap;
  margin-right: 9px;
  font-variant-numeric: tabular-nums;
}
.location {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 4px;
  color: #78787c;
  font-size: 12px;
  line-height: 16px;
}
.location svg { flex: none; }
</style>
