import { test, expect } from 'vitest';
import { buildAskCard, buildAskCardContext } from '../src/ask/card.js';

test('卡片：問題當標題、回答當內容、欄位順序、顏色', () => {
  const ctx = buildAskCardContext('台積電\n適合存股嗎', ['台積電(2330) 現價 1000']);
  const card = buildAskCard({ answer: '看[這](https://evil)', sources: [] }, ctx, 'local', { status: 'ok', sources: [{ title: 'T', url: 'https://x.tw' }] });
  expect(card.title).toBe('💬 台積電 適合存股嗎');
  expect(card.description).toBe('看這 (https://evil)');
  expect(card.color).toBe(0x5865F2);
  expect(card.fields.map((f) => f.name)).toEqual(['參考數據', '參考來源']);
  expect(card.footer.text).toBe('由桌機模型回答・已搜尋網路・AI 回答僅供參考');
});

test('沒有數據和來源時沒有欄位', () => {
  const card = buildAskCard({ answer: 'a', sources: [] }, buildAskCardContext('q', []), 'cloud');
  expect(card.fields).toEqual([]);
  expect(card.footer.text).toBe('目前使用線上模型回答（有每日額度限制）・未搜尋網路・AI 回答僅供參考');
});

test('問題超過 100 字時標題截斷', () => {
  expect(buildAskCardContext('字'.repeat(120), []).question).toBe('字'.repeat(100) + '…');
});
