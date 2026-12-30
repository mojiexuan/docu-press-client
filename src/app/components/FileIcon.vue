<template>
  <component
    :is="directory ? (expanded ? FolderOpen : Folder) : FileText"
    class="file-icon"
    :size="15"
    :stroke-width="1.65"
    aria-hidden="true"
  />
</template>

<script setup lang="ts">
import { FileText, Folder, FolderOpen } from '@lucide/vue';

defineProps<{ directory: boolean; expanded?: boolean }>();
</script>

<style scoped>
.file-icon {
  flex: none;
  color: #717176;
}
</style>
