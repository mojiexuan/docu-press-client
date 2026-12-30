# 在 DocuPress 里写作

一份笔记只需要一个页面。试着把光标移到**这段粗体**或 *这段斜体* 中间，再移到句尾，看看 Markdown 标记怎样出现和收起。

## 今天的写作清单

- [x] 写下第一段文字
- [ ] 整理笔记里的例子
- [ ] 检查标题和链接

> 写作时直接在正文里修改。按 `Ctrl+/` 可以查看完整源码。

## 记录一组数据

| 项目 | 第一周 | 第二周 |
| :--- | ---: | ---: |
| 新建笔记 | 8 | 12 |
| 整理归档 | 3 | 7 |

行内公式可以写作 $E=mc^2$。下面是一段 TypeScript 代码。

```ts
import { createMarkdown } from 'markdown-it-docu-press';

const markdown = createMarkdown();
const html = markdown.render('# 你好，DocuPress');
```

::: tip 快捷键
用 **Ctrl+Shift+L** 展开侧边栏，选择「大纲」可以跳转到不同章节。
:::

::: details 文档保存在哪里？
按 Ctrl+S 保存为本地 Markdown 文件。再次打开时，排版会从原文生成。
:::
