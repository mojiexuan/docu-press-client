// 优先向下展开，空间不足时选择更宽裕的一侧并允许列表内部滚动。
export function menuPosition(
  anchor: Pick<DOMRect, 'left' | 'width' | 'top' | 'bottom'>,
  contentHeight: number, viewportWidth: number, viewportHeight: number,
) {
  const margin = 8;
  const gap = 5;
  const below = viewportHeight - anchor.bottom - margin - gap;
  const above = anchor.top - margin - gap;
  const up = below < contentHeight && above > below;
  const height = Math.max(0, Math.min(contentHeight, up ? above : below));
  const width = Math.min(anchor.width, viewportWidth - 2 * margin);
  return {
    width, height,
    left: Math.max(margin, Math.min(anchor.left, viewportWidth - width - margin)),
    top: up ? anchor.top - height - gap : anchor.bottom + gap,
  };
}
