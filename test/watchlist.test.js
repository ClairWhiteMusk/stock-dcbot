import { test, expect } from 'vitest';
import { getWatchlist, addToWatchlist, removeFromWatchlist, classifySymbol, MAX_WATCH } from '../src/watchlist.js';
import { fakeKV } from './helpers.js';

const tsmc = { market: 'tw', code: '2330', twMarket: 'tse', name: '台積電' };
const aapl = { market: 'us', code: 'AAPL' };

test('classifySymbol', () => {
  expect(classifySymbol('2330')).toBe('tw');
  expect(classifySymbol('台積電')).toBe('tw');
  expect(classifySymbol('00878')).toBe('tw');
  expect(classifySymbol('00400A')).toBe('tw');
  expect(classifySymbol(' aapl ')).toBe('us');
  expect(classifySymbol('BRK.B')).toBe('us');
});

test('上限是 20 檔', () => expect(MAX_WATCH).toBe(20));

test('沒加過時是空清單', async () => {
  expect(await getWatchlist({ STOCK_KV: fakeKV() }, '111')).toEqual([]);
});

test('加入後讀得到', async () => {
  const env = { STOCK_KV: fakeKV() };
  expect(await addToWatchlist(env, '111', tsmc)).toBe('added');
  expect(await getWatchlist(env, '111')).toEqual([tsmc]);
  expect(env.STOCK_KV.store.has('watch:111')).toBe(true);
});

test('重複加入時回 duplicate，不會寫第二筆', async () => {
  const env = { STOCK_KV: fakeKV() };
  await addToWatchlist(env, '111', tsmc);
  expect(await addToWatchlist(env, '111', { ...tsmc, name: '其他' })).toBe('duplicate');
  expect(await getWatchlist(env, '111')).toHaveLength(1);
});

test('第 21 檔回 full', async () => {
  const items = Array.from({ length: 20 }, (_, i) => ({ market: 'us', code: `S${i}` }));
  const env = { STOCK_KV: fakeKV({ 'watch:111': JSON.stringify(items) }) };
  expect(await addToWatchlist(env, '111', aapl)).toBe('full');
  expect(await getWatchlist(env, '111')).toHaveLength(20);
});

test('刪除存在的回 removed', async () => {
  const env = { STOCK_KV: fakeKV({ 'watch:111': JSON.stringify([tsmc, aapl]) }) };
  expect(await removeFromWatchlist(env, '111', { market: 'us', code: 'AAPL' })).toBe('removed');
  expect(await getWatchlist(env, '111')).toEqual([tsmc]);
});

test('刪除不存在的回 missing', async () => {
  const env = { STOCK_KV: fakeKV({ 'watch:111': JSON.stringify([tsmc]) }) };
  expect(await removeFromWatchlist(env, '111', { market: 'us', code: 'AAPL' })).toBe('missing');
});

test('不同使用者的清單互不影響', async () => {
  const env = { STOCK_KV: fakeKV() };
  await addToWatchlist(env, '111', tsmc);
  await addToWatchlist(env, '222', aapl);
  expect(await getWatchlist(env, '111')).toEqual([tsmc]);
  expect(await getWatchlist(env, '222')).toEqual([aapl]);
});
