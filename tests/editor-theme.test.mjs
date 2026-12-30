import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { editableSelector } from '../scripts/editor-theme.ts';
import { defaults, parsePreferences, writingOverrides, writingFonts } from '../src/preferences.ts';

const theme = readFileSync(new URL(import.meta.resolve('markdown-it-docu-press/theme.css')), 'utf8');

test('引擎主题提供所有编辑区变量，编辑器不重新定义主题颜色或字体', () => {
  const tokens = new Set(Array.from(theme.matchAll(/(--dp-[\w-]+)\s*:/g), m => m[1]));
  for (const name of ['inline', 'editor']) {
    const css = readFileSync(new URL('../src/app/components/edit/' + name + '.css', import.meta.url), 'utf8');
    assert.doesNotMatch(css, /--dp-[\w-]+\s*:/);
    for (const [, key] of css.matchAll(/var\((--[\w-]+)\)/g)) {
      assert.ok(tokens.has(key) || ['--writing-width', '--writing-tab-size'].includes(key), key);
    }
  }
});

test('编辑行与引擎 CSS 共用标题、围栏、引用和表格样式，包含窄屏规则', () => {
  const selectors = theme.split('\n').map(line => editableSelector(line.split('{')[0].trim())).filter(Boolean);
  for (const kind of ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'quote', 'fence', 'list', 'cell', 'table-head', 'table-alt', 'table-row']) {
    assert.ok(selectors.some(s => s.includes('.cm-md-' + kind)), kind);
  }
  assert.ok(selectors.filter(s => s.endsWith(':where(.cm-md-h1)')).length >= 2);
  assert.equal(editableSelector('.other :where(pre)'), undefined);
  assert.equal(editableSelector('.dp-markdown :where(pre code)'), undefined);
});

test('升级时旧的默认行距跟随主题，非默认设置继续生效', () => {
  assert.deepEqual(writingOverrides(defaults), {});
  const old = parsePreferences(JSON.stringify({ lineHeight: 1.75, fontSize: 16, pageWidth: 640 }));
  assert.deepEqual(writingOverrides(old), {});
  assert.equal(old.pageWidth, 640);
  const custom = parsePreferences(JSON.stringify({ fontFamily: 'serif', fontSize: 19, lineHeight: 2 }));
  assert.deepEqual(writingOverrides(custom), { fontFamily: writingFonts.serif, fontSize: 19, lineHeight: 2 });
});
