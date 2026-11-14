import { test, expect, vi, beforeEach } from 'vitest';
import { fakeKV } from './helpers.js';

vi.mock('../src/data/twse.js', () => ({ fetchTwQuotes: vi.fn() }));
vi.mock('../src/data/finnhub.js', () => ({ fetchUsQuote: vi.fn() }));
vi.mock('../src/data/stocklist.js', async (orig) => ({ ...(await orig()), getStockList: vi.fn() }));

const { fetchTwQuotes } = await import('../src/data/twse.js');
const { fetchUsQuote } = await import('../src/data/finnhub.js');
const { getStockList } = await import('../src/data/stocklist.js');
const { watch } = await import('../src/commands/watch.js');

const NOW = new Date('2026-11-18T02:00:00Z');
const LIST = [
  { code: '2330', name: '台積電', market: 'tse' },
  { code: '0056', name: '元大高股息', market: 'tse' },
  { code: '00878', name: '國泰永續高股息', market: 'tse' },
  { code: '6488', name: '環球晶', market: 'otc' },
];
const q = (symbol, name, market = 'tw') =>
  ({ symbol, name, price: 100, change: 1, changePercent: 1, volume: null, time: null, noTrade: false, market });
const sub = (name, symbol) => ({
  member: { user: { id: '111' } },
  data: { name: 'watch', options: [{ name, type: 1, options: symbol === undefined ? [] : [{ name: 'symbol', type: 3, value: symbol }] }] },
});

let env;
beforeEach(() => {
  env = { STOCK_KV: fakeKV(), FINNHUB_API_KEY: 'KEY' };
  vi.mocked(getStockList).mockResolvedValue(LIST);
  vi.mocked(fetchTwQuotes).mockReset();
  vi.mocked(fetchUsQuote).mockReset();
});

const stored = () => JSON.parse(env.STOCK_KV.store.get('watch:111') ?? '[]');

test('add 台股用名稱加入，存代號和市場', async () => {
  const r = await watch(sub('add', '環球晶'), env, NOW);
  expect(r.embeds[0].description).toBe('已加入 環球晶 (6488)');
  expect(stored()).toEqual([{ market: 'tw', code: '6488', twMarket: 'otc', name: '環球晶' }]);
});

test('add 台股找不到時回傳 error', async () => {
  expect(await watch(sub('add', '9999'), env, NOW)).toEqual({ error: '找不到「9999」' });
});

test('add 台股多檔候選時回傳 error', async () => {
  expect((await watch(sub('add', '高股息'), env, NOW)).error).toContain('找到多檔');
});

test('add 美股先確認代號存在，存成大寫', async () => {
  vi.mocked(fetchUsQuote).mockResolvedValue(q('AAPL', 'AAPL', 'us'));
  const r = await watch(sub('add', 'aapl'), env, NOW);
  expect(r.embeds[0].description).toBe('已加入 AAPL');
  expect(stored()).toEqual([{ market: 'us', code: 'AAPL' }]);
});

test('add 美股不存在時回傳 error', async () => {
  vi.mocked(fetchUsQuote).mockResolvedValue(null);
  expect(await watch(sub('add', 'zzzz'), env, NOW)).toEqual({ error: '找不到「ZZZZ」' });
  expect(stored()).toEqual([]);
});

test('add 重複時回傳 error', async () => {
  await watch(sub('add', '2330'), env, NOW);
  expect(await watch(sub('add', '台積電'), env, NOW)).toEqual({ error: '台積電 (2330) 已經在自選股裡了' });
});

test('add 第 21 檔時回傳 error', async () => {
  env.STOCK_KV.store.set('watch:111', JSON.stringify(Array.from({ length: 20 }, (_, i) => ({ market: 'us', code: `S${i}` }))));
  expect(await watch(sub('add', '2330'), env, NOW)).toEqual({ error: '自選股最多 20 檔，請先用 /watch remove 移除' });
});

test('remove 台股用名稱移除', async () => {
  await watch(sub('add', '2330'), env, NOW);
  const r = await watch(sub('remove', '台積電'), env, NOW);
  expect(r.embeds[0].description).toBe('已移除 台積電 (2330)');
  expect(stored()).toEqual([]);
});

test('remove 美股不分大小寫', async () => {
  env.STOCK_KV.store.set('watch:111', JSON.stringify([{ market: 'us', code: 'AAPL' }]));
  const r = await watch(sub('remove', 'aapl'), env, NOW);
  expect(r.embeds[0].description).toBe('已移除 AAPL');
  expect(fetchUsQuote).not.toHaveBeenCalled();
});

test('remove 不存在的回傳 error', async () => {
  expect(await watch(sub('remove', '9999'), env, NOW)).toEqual({ error: '自選股裡沒有「9999」' });
});

test('remove 台股清單裡有但自選股沒有時回傳 error', async () => {
  expect(await watch(sub('remove', '2330'), env, NOW)).toEqual({ error: '自選股裡沒有「2330」' });
});

test('list 清單空的時候提示用法', async () => {
  const r = await watch(sub('list'), env, NOW);
  expect(r.embeds[0].description).toBe('自選股是空的，用 /watch add 加入');
});

test('list 台股和美股混在一起，台股只查一次，順序照加入順序', async () => {
  env.STOCK_KV.store.set('watch:111', JSON.stringify([
    { market: 'tw', code: '2330', twMarket: 'tse', name: '台積電' },
    { market: 'us', code: 'AAPL' },
    { market: 'tw', code: '6488', twMarket: 'otc', name: '環球晶' },
  ]));
  vi.mocked(fetchTwQuotes).mockResolvedValue([q('2330', '台積電'), q('6488', '環球晶')]);
  vi.mocked(fetchUsQuote).mockResolvedValue(q('AAPL', 'AAPL', 'us'));
  const r = await watch(sub('list'), env, NOW);
  expect(fetchTwQuotes).toHaveBeenCalledTimes(1);
  expect(fetchTwQuotes).toHaveBeenCalledWith([{ code: '2330', market: 'tse' }, { code: '6488', market: 'otc' }]);
  expect(r.embeds[0].title).toBe('我的自選股');
  expect(r.embeds[0].description.split('\n').map((l) => l.split('　')[0])).toEqual(['台積電 2330', 'AAPL', '環球晶 6488']);
});

test('list 某檔美股失敗時那一行顯示 —，其他照常', async () => {
  env.STOCK_KV.store.set('watch:111', JSON.stringify([{ market: 'us', code: 'AAPL' }, { market: 'us', code: 'MSFT' }]));
  vi.mocked(fetchUsQuote).mockImplementation(async (s) => { if (s === 'MSFT') throw new Error('FINNHUB_RATE_LIMIT'); return q(s, s, 'us'); });
  const lines = (await watch(sub('list'), env, NOW)).embeds[0].description.split('\n');
  expect(lines[0]).toContain('AAPL　100.00');
  expect(lines[1]).toBe('MSFT　—');
});

test('list 台股整批失敗時台股每行顯示 —', async () => {
  env.STOCK_KV.store.set('watch:111', JSON.stringify([{ market: 'tw', code: '2330', twMarket: 'tse', name: '台積電' }]));
  vi.mocked(fetchTwQuotes).mockRejectedValue(new Error('TWSE_UNAVAILABLE'));
  expect((await watch(sub('list'), env, NOW)).embeds[0].description.split('\n')[0]).toBe('台積電 2330　—');
});

test('預設匯出的 worker 註冊了 watch', async () => {
  const { handlers } = await import('../src/index.js');
  expect(handlers.watch).toBe(watch);
});

test('list 台股整批失敗時加註台股資料暫時無法取得', async () => {
  env.STOCK_KV.store.set('watch:111', JSON.stringify([{ market: 'tw', code: '2330', twMarket: 'tse', name: '台積電' }]));
  vi.mocked(fetchTwQuotes).mockRejectedValue(new Error('TWSE_UNAVAILABLE'));
  const lines = (await watch(sub('list'), env, NOW)).embeds[0].description.split('\n');
  expect(lines).toEqual(['台積電 2330　—', '台股資料暫時無法取得']);
});

test('list 美股遇到 429 時加註查詢太頻繁', async () => {
  env.STOCK_KV.store.set('watch:111', JSON.stringify([{ market: 'us', code: 'AAPL' }]));
  vi.mocked(fetchUsQuote).mockRejectedValue(new Error('FINNHUB_RATE_LIMIT'));
  const lines = (await watch(sub('list'), env, NOW)).embeds[0].description.split('\n');
  expect(lines[1]).toBe('美股查詢太頻繁，請一分鐘後再試');
});

test('list 美股其他錯誤時加註美股資料暫時無法取得', async () => {
  env.STOCK_KV.store.set('watch:111', JSON.stringify([{ market: 'us', code: 'AAPL' }]));
  vi.mocked(fetchUsQuote).mockRejectedValue(new Error('FINNHUB_UNAVAILABLE'));
  const lines = (await watch(sub('list'), env, NOW)).embeds[0].description.split('\n');
  expect(lines[1]).toBe('美股資料暫時無法取得');
});
