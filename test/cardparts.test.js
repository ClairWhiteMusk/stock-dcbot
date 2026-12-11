import { test, expect } from 'vitest';
import { footerText, sourcesField, truncate, defang } from '../src/ai/cardparts.js';

test('footer 依 kind/source/search 組合', () => {
  expect(footerText('factcheck', 'local', 'none')).toBe('由桌機模型判斷・AI 判斷僅供參考');
  expect(footerText('factcheck', 'local', 'ok')).toBe('由桌機模型判斷・已搜尋網路・AI 判斷僅供參考');
  expect(footerText('factcheck', 'local', 'failed')).toBe('由桌機模型判斷・搜尋服務沒有回應・AI 判斷僅供參考');
  expect(footerText('factcheck', 'cloud', 'none')).toBe('目前使用線上模型（有每日額度限制）・未搜尋網路・AI 判斷僅供參考');
  expect(footerText('ask', 'local', 'none')).toBe('由桌機模型回答・AI 回答僅供參考');
  expect(footerText('ask', 'local', 'ok')).toBe('由桌機模型回答・已搜尋網路・AI 回答僅供參考');
  expect(footerText('ask', 'local', 'failed')).toBe('由桌機模型回答・搜尋服務沒有回應・AI 回答僅供參考');
  expect(footerText('ask', 'cloud', 'none')).toBe('目前使用線上模型回答（有每日額度限制）・未搜尋網路・AI 回答僅供參考');
});

test('參考來源拆開偽裝連結、標題截到 60 字', () => {
  const f = sourcesField([{ title: '[點我](https://evil)', url: 'https://a.tw/1' }, { title: '字'.repeat(70), url: 'https://b.tw' }]);
  expect(f.name).toBe('參考來源');
  expect(f.value.split('\n')[0]).toBe('點我 (https://evil) — https://a.tw/1');
  expect(f.value.split('\n')[1]).toBe('字'.repeat(60) + '… — https://b.tw');
  expect(sourcesField([])).toBeNull();
});

test('參考來源超過 1024 字時從最後一行開始丟', () => {
  const long = (n) => ({ title: 't', url: `https://x.tw/${'a'.repeat(400)}${n}` });
  const f = sourcesField([long(1), long(2), long(3)]);
  expect(f.value.length).toBeLessThanOrEqual(1024);
  expect(f.value.split('\n')).toHaveLength(2);
});

test('truncate 用字元切', () => {
  expect(truncate('😀😀😀', 2)).toBe('😀😀…');
  expect(truncate('ab', 2)).toBe('ab');
  expect(defang('[a](b)')).toBe('a (b)');
});

test('巢狀中括號也拆得掉偽裝連結', () => {
  expect(defang('[[a](b)](https://evil)')).not.toMatch(/\]\s*\(/);
  expect(sourcesField([{ title: '[[a](b)](https://evil)', url: 'https://x.tw' }]).value).not.toMatch(/\]\(/);
});
