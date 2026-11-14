import { test, expect, afterEach, vi } from 'vitest';
import { fetchTwQuotes } from '../src/data/twse.js';
import { mockFetch, json } from './helpers.js';

afterEach(() => vi.unstubAllGlobals());

const tsmc = { c: '2330', n: '台積電', z: '1050.0000', y: '1035.0000', v: '23456', tlong: '1794551400000', ex: 'tse' };
const umc = { c: '2303', n: '聯電', z: '50.1000', y: '50.6000', v: '40000', tlong: '1794551400000', ex: 'tse' };
const taiex = { c: 't00', n: '發行量加權股價指數', z: '43675.12', y: '43091.87', tlong: '1794547980000', ex: 'tse' };

test('請求網址包含所有代號', async () => {
  const f = mockFetch([[/mis\.twse/, () => json({ msgArray: [tsmc] })]]);
  await fetchTwQuotes([{ code: '2330', market: 'tse' }, { code: '6488', market: 'otc' }]);
  expect(f.mock.calls[0][0]).toBe('https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=tse_2330.tw|otc_6488.tw&json=1&delay=0');
});

test('解析一般報價', async () => {
  mockFetch([[/mis\.twse/, () => json({ msgArray: [tsmc] })]]);
  const [q] = await fetchTwQuotes([{ code: '2330', market: 'tse' }]);
  expect(q).toEqual({
    symbol: '2330', name: '台積電', price: 1050, change: 15, changePercent: 1.45,
    volume: 23456, time: new Date(1794551400000), noTrade: false, estimated: false, market: 'tw',
  });
});

test('沒有成交價時改用昨收', async () => {
  mockFetch([[/mis\.twse/, () => json({ msgArray: [{ ...tsmc, z: '-' }] })]]);
  const [q] = await fetchTwQuotes([{ code: '2330', market: 'tse' }]);
  expect(q.price).toBe(1035);
  expect(q.change).toBe(0);
  expect(q.changePercent).toBe(0);
  expect(q.noTrade).toBe(true);
});

test('成交價是空字串時也改用昨收', async () => {
  mockFetch([[/mis\.twse/, () => json({ msgArray: [{ ...tsmc, z: '' }] })]]);
  const [q] = await fetchTwQuotes([{ code: '2330', market: 'tse' }]);
  expect(q.noTrade).toBe(true);
});

test('漲跌浮點數誤差會被修掉', async () => {
  mockFetch([[/mis\.twse/, () => json({ msgArray: [umc] })]]);
  const [q] = await fetchTwQuotes([{ code: '2303', market: 'tse' }]);
  expect(q.change).toBe(-0.5);
  expect(q.changePercent).toBe(-0.99);
});

test('多檔查詢照原本的順序回傳', async () => {
  mockFetch([[/mis\.twse/, () => json({ msgArray: [umc, tsmc] })]]);
  const qs = await fetchTwQuotes([{ code: '2330', market: 'tse' }, { code: '2303', market: 'tse' }]);
  expect(qs.map((q) => q.symbol)).toEqual(['2330', '2303']);
});

test('指數的成交量是 null', async () => {
  mockFetch([[/mis\.twse/, () => json({ msgArray: [taiex] })]]);
  const [q] = await fetchTwQuotes([{ code: 't00', market: 'tse' }]);
  expect(q.volume).toBeNull();
  expect(q.price).toBe(43675.12);
});

test('HTTP 500 時丟出 TWSE_UNAVAILABLE', async () => {
  mockFetch([[/mis\.twse/, () => new Response('err', { status: 500 })]]);
  await expect(fetchTwQuotes([{ code: '2330', market: 'tse' }])).rejects.toThrow('TWSE_UNAVAILABLE');
});

test('msgArray 缺少時丟出 TWSE_UNAVAILABLE', async () => {
  mockFetch([[/mis\.twse/, () => json({ rtmessage: 'Empty' })]]);
  await expect(fetchTwQuotes([{ code: '2330', market: 'tse' }])).rejects.toThrow('TWSE_UNAVAILABLE');
});

test('回應不是 JSON 時丟出 TWSE_UNAVAILABLE', async () => {
  mockFetch([[/mis\.twse/, () => new Response('<html>blocked</html>', { status: 200 })]]);
  await expect(fetchTwQuotes([{ code: '2330', market: 'tse' }])).rejects.toThrow('TWSE_UNAVAILABLE');
});

test('網路錯誤或逾時時丟出 TWSE_UNAVAILABLE', async () => {
  mockFetch([[/mis\.twse/, () => { throw new DOMException('timeout', 'TimeoutError'); }]]);
  await expect(fetchTwQuotes([{ code: '2330', market: 'tse' }])).rejects.toThrow('TWSE_UNAVAILABLE');
});

test('查不到的代號會被略過', async () => {
  mockFetch([[/mis\.twse/, () => json({ msgArray: [tsmc] })]]);
  const qs = await fetchTwQuotes([{ code: '2330', market: 'tse' }, { code: '9999', market: 'tse' }]);
  expect(qs).toHaveLength(1);
});

test('空清單不發請求', async () => {
  const f = mockFetch([]);
  expect(await fetchTwQuotes([])).toEqual([]);
  expect(f).not.toHaveBeenCalled();
});

test('今天已經有成交、但這次快照沒有成交價（集合競價）時，用最佳買價，不算尚無成交', async () => {
  mockFetch([[/mis\.twse/, () => json({ msgArray: [{ ...tsmc, z: '-', o: '1040.0000', b: '1048.0000_1047.0000_', a: '1049.0000_' }] })]]);
  const [q] = await fetchTwQuotes([{ code: '2330', market: 'tse' }]);
  expect(q.price).toBe(1048);
  expect(q.change).toBe(13);
  expect(q.noTrade).toBe(false);
  expect(q.estimated).toBe(true);
});

test('集合競價沒有買價時用賣價', async () => {
  mockFetch([[/mis\.twse/, () => json({ msgArray: [{ ...tsmc, z: '-', o: '1040.0000', b: '-', a: '1049.0000_' }] })]]);
  const [q] = await fetchTwQuotes([{ code: '2330', market: 'tse' }]);
  expect(q.price).toBe(1049);
});

test('今天還沒開出（o 不是數字）時才算尚無成交', async () => {
  mockFetch([[/mis\.twse/, () => json({ msgArray: [{ ...tsmc, z: '-', o: '-', b: '1048.0000_' }] })]]);
  const [q] = await fetchTwQuotes([{ code: '2330', market: 'tse' }]);
  expect(q.noTrade).toBe(true);
  expect(q.price).toBe(1035);
});

test('有成交價時 estimated 是 false', async () => {
  mockFetch([[/mis\.twse/, () => json({ msgArray: [tsmc] })]]);
  const [q] = await fetchTwQuotes([{ code: '2330', market: 'tse' }]);
  expect(q.estimated).toBe(false);
});
