<template>
  <section>
    <div class="heading">
      <h1>侧边栏</h1>
      <button v-if="changed" class="quiet" @click="reset"><RotateCcw :size="13" />恢复默认</button>
    </div>
    <h2>文件列表</h2>
    <div class="group">
      <div class="sample" role="group" aria-label="文件列表预览">
        <div v-for="note in preview" :key="note.name">
          <strong>{{ note.name }}</strong>
          <p v-if="p.showDate || p.showExcerpt">
            <span v-if="p.showDate">{{ note.date }}</span>{{ p.showExcerpt ? note.excerpt : '' }}
          </p>
        </div>
      </div>
      <PreferenceSelect label="排序方式" v-model="p.fileOrder" :options="fileOrders" />
      <PreferenceSwitch v-model="p.showExcerpt">显示笔记摘要</PreferenceSwitch>
      <PreferenceSwitch v-model="p.showDate">显示修改时间</PreferenceSwitch>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { RotateCcw } from '@lucide/vue';
import { defaults, preferences as p } from '../../preferences';
import PreferenceSelect from '../components/PreferenceSelect.vue';
import PreferenceSwitch from '../components/PreferenceSwitch.vue';

const fileOrders = [
  { value: 'modified-desc', label: '最近修改优先' },
  { value: 'modified-asc', label: '最早修改优先' },
  { value: 'name-asc', label: '文件名升序' },
  { value: 'name-desc', label: '文件名降序' },
] as const;
const items = [
  { name: '周末计划', date: '10:30', excerpt: '沿着河岸散步，带上相机和一本书。' },
  { name: '读书随记', date: '昨天', excerpt: '记下书中喜欢的段落，整理可以继续阅读的线索。' },
];
const preview = computed(() => p.fileOrder === 'modified-desc' || p.fileOrder === 'name-desc' ? items : [...items].reverse());
const changed = computed(() => p.fileOrder !== defaults.fileOrder || !p.showExcerpt || !p.showDate);
function reset() {
  p.fileOrder = defaults.fileOrder;
  p.showExcerpt = defaults.showExcerpt;
  p.showDate = defaults.showDate;
}
</script>

<style scoped>
.sample { padding-block: 0; }
.sample > div {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-height: 70px;
  padding-block: 7px;
}
@media (max-height: 480px) {
  .sample > div { min-height: 60px; }
}
.sample > div + div { border-top: 1px solid var(--line); }
strong { font-weight: 600; }
p { color: var(--muted); font-size: 13px; margin-top: 4px; }
p span { margin-right: 9px; font-size: 12px; font-variant-numeric: tabular-nums; }
</style>
