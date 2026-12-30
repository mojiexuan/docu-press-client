// 在不可见的排版窗口中运行，调用方等待这个 Promise 完成后再打印或分片截图。
(async () => {
  const main = document.querySelector('main.dp-markdown');
  if (!main) throw new Error('未找到导出正文。');
  await Promise.all(Array.from(document.images, async image => {
    image.loading = 'eager';
    try { await image.decode(); }
    catch { throw new Error('无法解码图片：' + (image.alt || '未命名图片')); }
  }));
  for (const table of main.querySelectorAll('table')) {
    const columns = table.rows[0]?.cells.length;
    if (!columns || table.clientWidth / columns >= 80) continue;
    table.style.fontSize = Math.max(10, Math.min(14, table.clientWidth / columns / 4)) + 'px';
    table.classList.add('compact');
  }
  await document.fonts.ready;
  for (const formula of main.querySelectorAll('.katex-display > .katex')) {
    const available = formula.parentElement.clientWidth;
    if (formula.scrollWidth > available && available) {
      formula.style.fontSize = parseFloat(getComputedStyle(formula).fontSize) * (available - 1) / formula.scrollWidth + 'px';
    }
  }
  if (matchMedia('print').matches) {
    const sheet = (297 - 2 * 18) * 96 / 25.4;
    for (const block of main.querySelectorAll('pre,blockquote,figure,ul,ol,.dp-container,.apidoc')) {
      const threshold = block.matches('ul,ol') ? .33 : .92;
      block.style.breakInside = block.offsetHeight < sheet * threshold ? 'avoid' : 'auto';
    }
    for (const table of main.querySelectorAll('table')) {
      const header = table.tHead;
      if (header && header.offsetHeight > sheet / 2) {
        header.style.display = 'table-row-group';
        header.style.breakInside = 'auto';
      }
      const available = sheet - (header?.offsetHeight || 0) - 4;
      for (const row of table.rows) {
        if (row.offsetHeight >= available) row.style.breakInside = 'auto';
      }
    }
  }
  return Math.ceil(Math.max(main.getBoundingClientRect().bottom, document.body.scrollHeight));
})()
