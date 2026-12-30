// CodeMirror 的行只能是 div。让它们匹配引擎中对应元素的规则，保留原有
// 媒体查询和层叠顺序。只扩展编辑区选择器，导出和预览 HTML 不做转换。
const elements: Record<string, string> = {
  h1: '.cm-md-h1', h2: '.cm-md-h2', h3: '.cm-md-h3',
  h4: '.cm-md-h4', h5: '.cm-md-h5', h6: '.cm-md-h6',
  blockquote: '.cm-md-quote', pre: '.cm-md-fence', ul: '.cm-md-list',
  table: '.cm-md-table-row', th: '.cm-md-table-head .cm-md-cell', td: '.cm-md-cell',
  'tbody tr:nth-child(even)': '.cm-md-table-alt',
};

export function editableSelector(selector: string) {
  if (selector === '.dp-markdown > :where(h2:not(:first-child))') {
    return '.dp-markdown .cm-content > :where(.cm-md-h2:not(:first-child))';
  }
  const group = /^\.dp-markdown :where\(([^:]*|tbody tr:nth-child\(even\))\)$/.exec(selector);
  if (!group) return;
  const aliases = group[1].split(',').map(name => elements[name.trim()]).filter(Boolean);
  if (aliases.length) return '.dp-markdown .cm-content :where(' + aliases.join(', ') + ')';
}
