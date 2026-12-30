<template>
  <section>
    <div class="heading">
      <h1>编辑器</h1>
      <button v-if="changed" class="quiet" @click="reset"><RotateCcw :size="13" />恢复默认</button>
    </div>
    <div class="group">
      <div class="sample dp-markdown" data-theme="light" role="group" aria-label="文字预览" :style="writingStyle()">
        <strong>写作日记</strong>
        <p>午后的阳光落在书页上。</p>
      </div>
      <PreferenceSelect label="正文字体" v-model="p.fontFamily" :options="fonts" />
      <div class="setting">
        <span>字号</span>
        <div class="control stepper" role="group" aria-label="字号">
          <button aria-label="减小字号" :disabled="p.fontSize <= 13" @click="p.fontSize--"><Minus :size="14" /></button>
          <output>{{ p.fontSize }} px</output>
          <button aria-label="增大字号" :disabled="p.fontSize >= 24" @click="p.fontSize++"><Plus :size="14" /></button>
        </div>
      </div>
      <PreferenceSelect label="行距" v-model="p.lineHeight" :options="lineHeights" />
      <PreferenceSelect label="正文最大宽度" v-model="p.pageWidth" :options="pageWidths" />
    </div>
    <h2>输入与源码</h2>
    <div class="group">
      <PreferenceSwitch v-model="p.autoPair">自动补全括号和引号</PreferenceSwitch>
      <PreferenceSwitch v-model="p.lineNumbers">源码模式显示行号</PreferenceSwitch>
      <PreferenceSelect label="Tab 缩进宽度" v-model="p.tabSize" :options="tabSizes" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { Minus, Plus, RotateCcw } from '@lucide/vue';
import 'markdown-it-docu-press/theme.css';
import { defaults, preferences as p, writingFonts, writingStyle } from '../../preferences';
import PreferenceSelect from '../components/PreferenceSelect.vue';
import PreferenceSwitch from '../components/PreferenceSwitch.vue';

const fonts = [
  { value: 'sans', label: '主题默认' },
  { value: 'serif', label: '衬线体', fontFamily: writingFonts.serif },
  { value: 'mono', label: '等宽字体', fontFamily: writingFonts.mono },
] as const;
const lineHeights = [1.5, defaults.lineHeight, 2].map(value => ({ value, label: value + ' 倍' }));
const pageWidths = [640, 800, 960, 0].map(value => ({ value, label: value ? value + ' px' : '全宽' }));
const tabSizes = [
  { value: 2, label: '2 个空格' },
  { value: 4, label: '4 个空格' },
] as const;

const fields = ['fontFamily', 'fontSize', 'lineHeight', 'pageWidth', 'tabSize', 'autoPair', 'lineNumbers'] as const;
const changed = computed(() => fields.some(key => p[key] !== defaults[key]));
function reset() {
  Object.assign(p, Object.fromEntries(fields.map(key => [key, defaults[key]])));
}
</script>

<style scoped>
.sample {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-height: 104px;
  padding-block: 6px;
}
.sample p { margin: 0; }
.group { --row-height: 46px; }
.stepper {
  display: flex;
  align-items: center;
  width: var(--picker-width);
  flex: none;
}
.stepper button {
  display: grid;
  place-items: center;
  width: 34px;
  height: 100%;
  color: var(--text);
  border-radius: calc(var(--radius-control) - 1px);
}
.stepper button:enabled:hover { background: var(--hover); color: var(--ink); }
.stepper output { text-align: center; flex: 1; }
</style>
