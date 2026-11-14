import { test, expect } from 'vitest';
import { quoteEmbed, listEmbed, formatNumber } from '../src/format.js';

const TW_OPEN = new Date('2026-11-18T02:00:00Z');
const TW_CLOSED = new Date('2026-11-18T08:00:00Z');
const up = { symbol: '2330', name: '台積電', price: 1050, change: 15, changePercent: 1.45, volume: 23456, time: null, noTrade: false, market: 'tw' };
const down = { ...up, change: -5, changePercent: -0.48 };
const flat = { ...up, change: 0, changePercent: 0 };
const us = { symbol: 'AAPL', name: 'AAPL', price: 231.5, change: 1.2, changePercent: 0.52, volume: null, time: null, noTrade: false, market: 'us' };

test('formatNumber 加千分位、兩位小數', () => expect(formatNumber(12345.6)).toBe('12,345.60'));
test('title 是名稱加代號', () => expect(quoteEmbed(up, TW_OPEN).title).toBe('台積電 (2330)'));
test('名稱跟代號一樣時只顯示代號', () => expect(quoteEmbed(us, TW_OPEN).title).toBe('AAPL'));
test('上漲時是紅色、▲', () => {
  const e = quoteEmbed(up, TW_OPEN);
  expect(e.color).toBe(0xE53935);
  expect(e.description).toBe('**1,050.00**  ▲ 15.00 (+1.45%)');
});
test('下跌時是綠色、▼', () => {
  const e = quoteEmbed(down, TW_OPEN);
  expect(e.color).toBe(0x43A047);
  expect(e.description).toBe('**1,050.00**  ▼ 5.00 (-0.48%)');
});
test('平盤時是灰色、—', () => {
  const e = quoteEmbed(flat, TW_OPEN);
  expect(e.color).toBe(0x9E9E9E);
  expect(e.description).toContain('—');
});
test('台股成交量單位是張', () => expect(quoteEmbed(up, TW_OPEN).fields).toEqual([{ name: '成交量', value: '23,456 張', inline: true }]));
test('成交量是 null 時不顯示', () => expect(quoteEmbed(us, TW_OPEN).fields ?? []).toEqual([]));
test('盤中時 footer 顯示盤中', () => expect(quoteEmbed(up, TW_OPEN).footer.text).toBe('盤中'));
test('收盤時 footer 顯示已收盤', () => expect(quoteEmbed(up, TW_CLOSED).footer.text).toBe('已收盤'));
test('noTrade 時 footer 顯示尚無成交', () => expect(quoteEmbed({ ...up, noTrade: true }, TW_OPEN).footer.text).toBe('尚無成交，顯示昨收'));
test('美股依紐約時間判斷開盤', () => expect(quoteEmbed(us, TW_OPEN).footer.text).toBe('已收盤')); // 台北 10:00 = 紐約 21:00
test('listEmbed 每檔一行', () => {
  const e = listEmbed('我的自選股', [up, down], TW_OPEN);
  expect(e.title).toBe('我的自選股');
  expect(e.color).toBe(0x9E9E9E);
  expect(e.description.split('\n')).toEqual([
    '台積電 2330　1,050.00　▲ +1.45%',
    '台積電 2330　1,050.00　▼ -0.48%',
  ]);
});
test('listEmbed 美股名稱跟代號一樣時只寫一次', () => {
  expect(listEmbed('x', [us], TW_OPEN).description).toBe('AAPL　231.50　▲ +0.52%');
});
test('listEmbed 查不到報價的那一行顯示 —', () => {
  expect(listEmbed('x', [{ symbol: '2330', name: '台積電', missing: true }], TW_OPEN).description).toBe('台積電 2330　—');
});

test('estimated 時 footer 顯示暫無成交價、以最佳買賣價估計', () => {
  expect(quoteEmbed({ ...up, estimated: true }, TW_OPEN).footer.text).toBe('盤中・暫無即時成交價，以最佳買賣價估計');
});
test('listEmbed footer 標示各市場狀態（台北 10:00：台股盤中、美股已收盤）', () => {
  expect(listEmbed('x', [up, us], TW_OPEN).footer.text).toBe('台股 盤中｜美股 已收盤');
});
test('listEmbed 只有台股時只標台股', () => {
  expect(listEmbed('x', [up], TW_CLOSED).footer.text).toBe('台股 已收盤');
});
test('listEmbed 尚無成交的那一行加註', () => {
  expect(listEmbed('x', [{ ...up, noTrade: true }], TW_OPEN).description).toBe('台積電 2330　1,050.00　▲ +1.45%（尚無成交）');
});
test('listEmbed 估計價的那一行加註', () => {
  expect(listEmbed('x', [{ ...up, estimated: true }], TW_OPEN).description).toBe('台積電 2330　1,050.00　▲ +1.45%（估）');
});
test('listEmbed 只有查不到的行時沒有 footer', () => {
  expect(listEmbed('x', [{ symbol: '2330', name: '台積電', missing: true }], TW_OPEN).footer).toBeUndefined();
});
