<template>
  <section>
    <h1>快捷键</h1>
    <div class="search control" role="search">
      <Search :size="16" aria-hidden="true" />
      <input
        ref="search"
        v-model="query"
        role="searchbox"
        placeholder="搜索操作或快捷键"
        aria-label="搜索操作或快捷键"
        autocomplete="off"
        spellcheck="false"
        @keydown.esc="clearSearch"
      />
      <button v-if="query" type="button" aria-label="清空搜索" @click="clearSearch">
        <X :size="15" />
      </button>
    </div>
    <p v-if="!matches.length" role="status">没有匹配的快捷键</p>
    <template v-for="group in matches" :key="group.title">
      <h2>{{ group.title }}</h2>
      <dl class="group">
        <div v-for="[action, shortcut] in group.items" :key="action">
          <dt>{{ action }}</dt>
          <dd :aria-label="shortcut">
            <kbd v-for="key in shortcut.split('+')" :key="key">{{ key }}</kbd>
          </dd>
        </div>
      </dl>
    </template>
  </section>
</template>

<script setup lang="ts">
import { Search, X } from '@lucide/vue';
import { computed, ref, useTemplateRef } from 'vue';

type Shortcut = [action: string, shortcut: string];
const groups: { title: string; items: Shortcut[] }[] = [
  { title: '文件', items: [
    ['新建笔记', 'Ctrl+N'],
    ['打开文件', 'Ctrl+O'],
    ['快速打开', 'Ctrl+P'],
    ['保存', 'Ctrl+S'],
    ['另存为', 'Ctrl+Shift+S'],
    ['打开设置', 'Ctrl+,'],
  ] },
  { title: '编辑', items: [
    ['撤销', 'Ctrl+Z'],
    ['重做', 'Ctrl+Y'],
    ['全选', 'Ctrl+A'],
    ['查找和替换', 'Ctrl+F'],
    ['查找下一个', 'F3'],
    ['查找上一个', 'Shift+F3'],
    ['跳转到行', 'Ctrl+Alt+G'],
  ] },
  { title: '段落', items: [
    ...Array.from({ length: 6 }, (_, i): Shortcut => ['标题 ' + (i + 1), 'Ctrl+' + (i + 1)]),
    ['正文', 'Ctrl+0'],
    ['代码块', 'Ctrl+Shift+K'],
    ['公式块', 'Ctrl+Shift+M'],
    ['表格', 'Ctrl+T'],
    ['表格中的下一个单元格', 'Tab'],
    ['表格中的上一个单元格', 'Shift+Tab'],
  ] },
  { title: '格式', items: [
    ['加粗', 'Ctrl+B'],
    ['斜体', 'Ctrl+I'],
    ['删除线', 'Ctrl+Shift+X'],
    ['超链接', 'Ctrl+K'],
    ['图像', 'Ctrl+Shift+I'],
  ] },
  { title: '视图', items: [
    ['显示或隐藏侧边栏', 'Ctrl+Shift+L'],
    ['源代码模式', 'Ctrl+/'],
    ['专注模式', 'F8'],
    ['打字机模式', 'F9'],
  ] },
  { title: '文件列表和文件树', items: [
    ['重命名', 'F2'],
    ['移到回收站', 'Delete'],
    ['选中第一项', 'Home'],
    ['选中最后一项', 'End'],
  ] },
];

const query = ref('');
const search = useTemplateRef('search');
const matches = computed(() => {
  const text = query.value.normalize('NFKC').trim().toLowerCase();
  if (!text) return groups;
  const phrase = text.replace(/\s+/g, '');
  const keys = text.split(/[\s+]+/).filter(Boolean);
  return groups.map(({ title, items }) => ({
    title,
    items: items.filter(([action, shortcut]) => {
      if (title.includes(phrase) || action.replace(/\s+/g, '').includes(phrase)) return true;
      const caps = shortcut.toLowerCase().split('+');
      return keys.length && keys.every(key => caps.some(cap => cap === key || (key.length > 1 && cap.startsWith(key))));
    }),
  })).filter(group => group.items.length);
});

function clearSearch(event: MouseEvent | KeyboardEvent) {
  if (!query.value || ('isComposing' in event && event.isComposing)) return;
  event.stopPropagation();
  query.value = '';
  search.value?.focus();
}
</script>

<style scoped>
.search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 7px 0 10px;
  color: var(--muted);
}

.search input:focus-visible { outline: none; }
.search input::placeholder { color: var(--muted); }

input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  font: inherit;
  color: var(--ink);
}

button {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: var(--radius-small);
  color: inherit;
}

button:hover, button:focus-visible {
  background: var(--soft);
  color: var(--ink);
}

dl > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 40px;
  gap: 12px;
}

dd {
  display: flex;
  gap: 4px;
}

kbd {
  min-width: 23px;
  padding: 0 6px;
  line-height: 19px;
  color: var(--text);
  border: 1px solid var(--border);
  border-bottom-width: 2px;
  border-radius: var(--radius-small);
  background: var(--soft);
  font-family: inherit;
  font-size: 12px;
  text-align: center;
}

p {
  text-align: center;
  margin-top: 32px;
  color: var(--muted);
}
</style>
