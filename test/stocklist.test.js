import { test, expect, afterEach, vi } from 'vitest';
import { getStockList, resolveTwSymbol } from '../src/data/stocklist.js';
import { fakeKV, mockFetch, json } from './helpers.js';

afterEach(() => vi.unstubAllGlobals());

const list = [
  { code: '2330', name: '台積電', market: 'tse' },
  { code: '2303', name: '聯電', market: 'tse' },
  { code: '6488', name: '環球晶', market: 'otc' },
  { code: '00878', name: '國泰永續高股息', market: 'tse' },
  { code: '00919', name: '群益台灣精選高息', market: 'tse' },
  { code: '00400A', name: '主動國泰動能高息', market: 'tse' },
];

test('用代號找到', () => expect(resolveTwSymbol('2330', list).match.code).toBe('2330'));
test('代號前後有空白也找得到', () => expect(resolveTwSymbol(' 2330 ', list).match.code).toBe('2330'));
test('代號不分大小寫', () => expect(resolveTwSymbol('00400a', list).match.code).toBe('00400A'));
test('用名稱找到', () => expect(resolveTwSymbol('環球晶', list).match.market).toBe('otc'));
test('部分名稱只對到一檔時直接回傳', () => expect(resolveTwSymbol('台積', list).match.code).toBe('2330'));
test('部分名稱對到多檔時回傳候選，名稱短的在前', () => {
  const r = resolveTwSymbol('高', list);
  expect(r.candidates.map((c) => c.code)).toEqual(['00878', '00400A', '00919']);
});
test('候選最多 5 筆', () => {
  const many = Array.from({ length: 8 }, (_, i) => ({ code: String(1000 + i), name: `測試${i}`, market: 'tse' }));
  expect(resolveTwSymbol('測試', many).candidates).toHaveLength(5);
});
test('找不到', () => expect(resolveTwSymbol('9999', list).notFound).toBe(true));
test('空字串是找不到', () => expect(resolveTwSymbol('  ', list).notFound).toBe(true));

const NOW = new Date('2026-11-18T02:00:00Z');
const twseRows = [{ Code: '2330', Name: '台積電' }];
const tpexRows = [{ SecuritiesCompanyCode: '6488', CompanyName: '環球晶' }];
const routes = () => [
  [/openapi\.twse/, () => json(twseRows)],
  [/tpex\.org\.tw/, () => json(tpexRows)],
];

test('KV 資料還新時不重新抓', async () => {
  const kv = fakeKV({ stocklist: JSON.stringify({ updatedAt: NOW.getTime() - 3600e3, items: list }) });
  const f = mockFetch(routes());
  expect(await getStockList({ STOCK_KV: kv }, NOW)).toEqual(list);
  expect(f).not.toHaveBeenCalled();
});

test('KV 是空的時候抓上市加上櫃並寫回', async () => {
  const kv = fakeKV();
  mockFetch(routes());
  const items = await getStockList({ STOCK_KV: kv }, NOW);
  expect(items).toEqual([
    { code: '2330', name: '台積電', market: 'tse' },
    { code: '6488', name: '環球晶', market: 'otc' },
  ]);
  const saved = JSON.parse(kv.store.get('stocklist'));
  expect(saved).toEqual({ updatedAt: NOW.getTime(), items });
});

test('KV 資料超過 24 小時時重新抓', async () => {
  const kv = fakeKV({ stocklist: JSON.stringify({ updatedAt: NOW.getTime() - 25 * 3600e3, items: list }) });
  const f = mockFetch(routes());
  const items = await getStockList({ STOCK_KV: kv }, NOW);
  expect(f).toHaveBeenCalledTimes(2);
  expect(items).toHaveLength(2);
});

test('重新抓失敗時沿用舊資料', async () => {
  const kv = fakeKV({ stocklist: JSON.stringify({ updatedAt: 0, items: list }) });
  mockFetch([[/./, () => new Response('down', { status: 503 })]]);
  expect(await getStockList({ STOCK_KV: kv }, NOW)).toEqual(list);
});

test('其中一個來源回空陣列時當成失敗，沿用舊資料', async () => {
  const kv = fakeKV({ stocklist: JSON.stringify({ updatedAt: 0, items: list }) });
  mockFetch([[/openapi\.twse/, () => json([])], [/tpex\.org\.tw/, () => json(tpexRows)]]);
  expect(await getStockList({ STOCK_KV: kv }, NOW)).toEqual(list);
});

test('沒有任何資料時丟出 STOCKLIST_UNAVAILABLE', async () => {
  mockFetch([[/./, () => { throw new TypeError('network'); }]]);
  await expect(getStockList({ STOCK_KV: fakeKV() }, NOW)).rejects.toThrow('STOCKLIST_UNAVAILABLE');
});

test('櫃買中心連不到時，用證交所清單加上快取裡的上櫃股票', async () => {
  const kv = fakeKV({ stocklist: JSON.stringify({ updatedAt: 0, items: list }) });
  mockFetch([
    [/openapi\.twse/, () => json(twseRows)],
    [/tpex\.org\.tw/, () => { throw new Error('TimeoutError'); }],
  ]);
  const items = await getStockList({ STOCK_KV: kv }, NOW);
  expect(items).toEqual([
    { code: '2330', name: '台積電', market: 'tse' },
    { code: '6488', name: '環球晶', market: 'otc' },
  ]);
  expect(JSON.parse(kv.store.get('stocklist'))).toEqual({ updatedAt: NOW.getTime(), items });
});

test('櫃買中心連不到又沒有快取時，只回上市股票', async () => {
  const kv = fakeKV();
  mockFetch([
    [/openapi\.twse/, () => json(twseRows)],
    [/tpex\.org\.tw/, () => new Response('down', { status: 503 })],
  ]);
  expect(await getStockList({ STOCK_KV: kv }, NOW)).toEqual([{ code: '2330', name: '台積電', market: 'tse' }]);
});

test('downloadList 兩邊都抓得到時回傳完整清單', async () => {
  const { downloadList } = await import('../src/data/stocklist.js');
  mockFetch(routes());
  expect(await downloadList()).toEqual([
    { code: '2330', name: '台積電', market: 'tse' },
    { code: '6488', name: '環球晶', market: 'otc' },
  ]);
});
