import assert from 'node:assert/strict';
import test from 'node:test';
import { menuPosition } from '../src/settings/components/menuPosition.ts';

test('设置选项默认在按钮下方展开，左右与按钮对齐', () => {
  const button = { left: 616, top: 221, bottom: 253, width: 146 };
  assert.deepEqual(menuPosition(button, 76, 800, 600), {
    left: 616, top: 258, width: 146, height: 76,
  });
});

test('底部选择器向上弹出，保留间距并避开窗口右边缘', () => {
  const button = { left: 450, top: 352, bottom: 384, width: 130 };
  assert.deepEqual(menuPosition(button, 144, 580, 400), {
    left: 442, top: 203, width: 130, height: 144,
  });
});

test('上下空间都不足时选择空间更大的一侧并限制高度', () => {
  const button = { left: 24, top: 160, bottom: 192, width: 146 };
  assert.equal(menuPosition(button, 440, 580, 400).height, 195);
  assert.deepEqual(menuPosition(button, 440, 580, 300), {
    left: 24, top: 8, width: 146, height: 147,
  });
});
