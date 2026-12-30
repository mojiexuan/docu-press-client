import assert from 'node:assert/strict';
import test from 'node:test';
import { extractExcerpt } from 'markdown-it-docu-press/editor';
import { noteDate, noteExcerpt, noteLocation, observeNote } from '../src/app/components/noteSummary.ts';

test('标题只隐藏 Markdown 扩展名，目录相对于笔记根路径', () => {
  assert.deepEqual(noteLocation('D:\\DocuPress\\周记.12.MD', 'd:\\docupress\\'), {
    title: '周记.12', folder: '',
  });
  assert.deepEqual(noteLocation('D:\\DocuPress\\一月\\第一周\\周记.Markdown', 'D:\\DocuPress'), {
    title: '周记', folder: '一月/第一周',
  });
  assert.deepEqual(noteLocation('/notes/计划/草稿.md', '/notes/'), { title: '草稿', folder: '计划' });
  assert.equal(noteLocation('/notes_archive/计划/草稿.md', '/notes').folder, '');
  assert.equal(noteLocation('/计划/草稿.md', '/').folder, '计划');
});

test('修改时间使用本地日历日期，未知时间不显示默认日期', () => {
  assert.equal(noteDate(new Date(2026, 1, 8, 23, 59).getTime()), '2026/02/08');
  assert.equal(noteDate(0), '');
  assert.equal(noteDate(NaN), '');
});

test('忽略文档头、重复的 ATX 和下划线标题，保留不同标题与正文', () => {
  const text = '\uFEFF---\r\ntitle: 周记\r\n---\r\n# **周记**\r\n\r\n## 周三\r\n> 记录 *天气*';
  assert.equal(noteExcerpt(text, '周记'), '周三 记录 天气');
  assert.equal(noteExcerpt('DOCUPRESS\n====\n\n支持实时写作', 'DocuPress'), '支持实时写作');
  assert.equal(noteExcerpt('\uFEFF# 周记\n\n正文', '周记'), '正文');
  assert.equal(noteExcerpt('# 新建笔记\n', '新建笔记'), '');
  assert.equal(noteExcerpt('', '标题'), '');
});

test('去除 Markdown 链接、图片、任务标记及容器围栏，仅摘取文字', () => {
  const text = [
    '::: tip 提示',
    '查看 [**示例**](https://example.org/a(b)) ![外部图片](https://example.org/p.jpg)',
    ':::',
    '',
    '- [x] `完成`',
    '- [ ] ~~稍后~~',
  ].join('\n');
  assert.equal(noteExcerpt(text, '示例'), '提示 查看 示例 完成 稍后');
});

test('摘要使用编辑器的容器、任务、公式和 API 语法，支持折叠块嵌套', () => {
  const text = [
    ':::: details 证明',
    '# 勾股定理',
    '::: info 已知条件',
    '- [x] 直角边 $a$ 和 $b$',
    ':::',
    '$$',
    'a^2+b^2=c^2',
    '$$',
    '::::',
    '@apiStart',
    '@apiName 示例',
    '@apiPath /example',
    '@apiEnd',
    '结论',
  ].join('\n');
  assert.equal(noteExcerpt(text, '勾股定理'), '证明 已知条件 直角边 a 和 b a^2+b^2=c^2 结论');
});

test('摘要遵循引擎注册的自定义组件，保留代码块中的字面标记，不调用渲染器', () => {
  const options = {
    markdown: { html: false },
    components: { note: () => assert.fail('不应生成组件 HTML') },
    fences: { txt: () => assert.fail('不应生成代码 HTML') },
  };
  const text = '::: note 说明\n**正文**\n:::\n\n~~~txt\n::: tip 原样保留\n:::\n~~~';
  assert.equal(extractExcerpt(text, '标题', options), '说明 正文 ::: tip 原样保留 :::');
  assert.equal(options.markdown.html, false);
});

test('摘要排除 HTML 标签、脚本块和图片地址，保留普通文字', () => {
  const text = [
    '<script>alert(1)</script>',
    '',
    '<img src="https://example.org/p.png" onerror="alert(2)">',
    '',
    '正文 <b>粗体</b> &amp; 说明',
  ].join('\n');
  assert.equal(noteExcerpt(text, '标题'), '正文 粗体 & 说明');
});

test('行内脚本、样式、容器标题中的图片与未完整读取的地址不会进入摘要', () => {
  const text = [
    '::: warning 注意 ![私有图片](assets/private.png)',
    '前文 <ScRipt defer>alert(42)</sCript> <style>p { color: red }</style> 后文',
    ':::',
    '',
    '图片 ![封面](https://example.com/' + 'a'.repeat(1600) + '.png)',
  ].join('\n');
  assert.equal(noteExcerpt(text, '标题'), '注意 前文 后文 图片');
  assert.equal(noteExcerpt('预览 <img src="https://example.com', '标题'), '预览');
  assert.equal(noteExcerpt('前文 <script>\n\nalert(1)\n\n</script>\n\n后文', '标题'), '前文 后文');
});

test('长笔记只读取开头，避免截断表情字符', () => {
  const result = noteExcerpt('甲' + '🌱'.repeat(3000), '标题');
  assert.equal(result, '甲' + '🌱'.repeat(179));
  assert.equal(noteExcerpt(' '.repeat(1536) + '后文', '标题'), '');
});

test('可见性通知只送到对应条目，卸载后忽略排队中的事件', () => {
  const calls = [];
  const previous = globalThis.IntersectionObserver;
  let notify;
  globalThis.IntersectionObserver = class {
    constructor(callback) { notify = callback; }
    observe(target) { calls.push(['observe', target]); }
    unobserve(target) { calls.push(['unobserve', target]); }
  };
  try {
    const a = {}, b = {};
    const stopA = observeNote(a, shown => calls.push(['a', shown]));
    const stopB = observeNote(b, shown => calls.push(['b', shown]));
    notify([{ target: a, isIntersecting: true }, { target: b, isIntersecting: false }]);
    stopA();
    notify([{ target: a, isIntersecting: false }, { target: b, isIntersecting: true }]);
    stopB();
    assert.deepEqual(calls, [
      ['observe', a], ['observe', b], ['a', true], ['b', false],
      ['unobserve', a], ['b', true], ['unobserve', b],
    ]);
  } finally {
    if (previous) globalThis.IntersectionObserver = previous;
    else delete globalThis.IntersectionObserver;
  }
});
