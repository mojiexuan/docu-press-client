import { reactive, ref, watch } from 'vue';
import { savedOrder, type Order } from './app/components/noteList.ts';

export interface Preferences {
  restoreLast: boolean;
  autoCheckUpdates: boolean;
  startPanel: 'list' | 'tree' | 'outline' | 'hidden';
  fileOrder: Order;
  showExcerpt: boolean;
  showDate: boolean;
  extension: '.md' | '.markdown';
  fontFamily: 'sans' | 'serif' | 'mono';
  fontSize: number;
  lineHeight: number;
  pageWidth: number;
  tabSize: 2 | 4;
  autoPair: boolean;
  lineNumbers: boolean;
}

export const writingFonts = {
  sans: undefined,
  serif: 'Georgia, "Songti SC", "SimSun", serif',
  mono: '"Cascadia Mono", Consolas, "Microsoft YaHei UI", monospace',
};

export const defaults: Readonly<Preferences> = {
  restoreLast: true, autoCheckUpdates: true,
  startPanel: 'list', fileOrder: 'modified-desc', showExcerpt: true, showDate: true,
  extension: '.md', fontFamily: 'sans', fontSize: 16, lineHeight: 1.8, pageWidth: 800,
  tabSize: 2, autoPair: true, lineNumbers: true,
};

const key = 'docupress.preferences';
export const preferences = reactive<Preferences>({ ...defaults });
export const saveState = ref<'idle' | 'saved' | 'error'>('idle');

// 默认值交给引擎。编辑、设置预览和导出只传入用户调整过的选项。
export function writingOverrides({ fontFamily, fontSize, lineHeight } = preferences) {
  return {
    ...(fontFamily !== defaults.fontFamily && { fontFamily: writingFonts[fontFamily] }),
    ...(fontSize !== defaults.fontSize && { fontSize }),
    ...(lineHeight !== defaults.lineHeight && { lineHeight }),
  };
}

export function writingStyle() {
  const { fontFamily, fontSize, lineHeight } = writingOverrides();
  return {
    '--dp-font': fontFamily,
    '--dp-font-size': fontSize && fontSize + 'px',
    '--dp-line-height': lineHeight,
  };
}

export function parsePreferences(value: string | null, legacyOrder: string | null = null): Preferences {
  const result = { ...defaults, fileOrder: savedOrder(legacyOrder) };
  if (!value) return result;
  let data;
  try { data = JSON.parse(value); } catch { return result; }
  if (!data || typeof data !== 'object') return result;
  for (const field of ['restoreLast', 'autoCheckUpdates', 'showExcerpt', 'showDate', 'autoPair', 'lineNumbers'] as const) {
    if (typeof data[field] === 'boolean') result[field] = data[field];
  }
  if (['list', 'tree', 'outline', 'hidden'].includes(data.startPanel)) result.startPanel = data.startPanel;
  if (data.fileOrder !== undefined) result.fileOrder = savedOrder(data.fileOrder);
  if (data.extension === '.markdown') result.extension = data.extension;
  if (['sans', 'serif', 'mono'].includes(data.fontFamily)) result.fontFamily = data.fontFamily;
  if (Number.isInteger(data.fontSize) && data.fontSize >= 13 && data.fontSize <= 24) result.fontSize = data.fontSize;
  // 旧版会在保存任意设置时写入默认行距 1.75，升级时让它跟随引擎。
  if ([1.5, defaults.lineHeight, 2].includes(data.lineHeight)) result.lineHeight = data.lineHeight;
  if ([640, 800, 960, 0].includes(data.pageWidth)) result.pageWidth = data.pageWidth;
  if (data.tabSize === 4) result.tabSize = 4;
  return result;
}

// 两个 WebView 分别初始化。接收对端更新时不再写回，避免同步循环。
export function connectPreferences(target: Window) {
  let syncing = false;
  let last: Preferences = { ...defaults };
  function apply(data: Preferences) {
    syncing = true;
    last = data;
    Object.assign(preferences, data);
    syncing = false;
  }
  try {
    apply(parsePreferences(target.localStorage.getItem(key), target.localStorage.getItem('fileOrder')));
  } catch {
    saveState.value = 'error';
  }

  function receive(event: StorageEvent) {
    if (event.key === key || event.key === null) apply(parsePreferences(event.newValue));
  }
  target.addEventListener('storage', receive);
  const stop = watch(preferences, data => {
    if (syncing) return;
    try {
      target.localStorage.setItem(key, JSON.stringify(data));
      last = { ...data };
      saveState.value = 'saved';
    } catch {
      apply(last);
      saveState.value = 'error';
    }
  }, { flush: 'sync' });
  return () => {
    stop();
    target.removeEventListener('storage', receive);
  };
}
