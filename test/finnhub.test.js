import { test, expect, afterEach, vi } from 'vitest';
import { fetchUsQuote } from '../src/data/finnhub.js';
import { mockFetch, json } from './helpers.js';

afterEach(() => vi.unstubAllGlobals());

const aapl = { c: 231.5, d: 1.2, dp: 0.5211, h: 232, l: 229, o: 230, pc: 230.3, t: 1794600000 };

test('解析報價，代號轉成大寫', async () => {
  const f = mockFetch([[/finnhub/, () => json(aapl)]]);
  const q = await fetchUsQuote('aapl', 'KEY');
  expect(f.mock.calls[0][0]).toBe('https://finnhub.io/api/v1/quote?symbol=AAPL&token=KEY');
  expect(q).toEqual({
    symbol: 'AAPL', name: 'AAPL', price: 231.5, change: 1.2, changePercent: 0.52,
    volume: null, time: new Date(1794600000 * 1000), noTrade: false, market: 'us',
  });
});

test('代號前後空白會被去掉', async () => {
  const f = mockFetch([[/finnhub/, () => json(aapl)]]);
  await fetchUsQuote(' msft ', 'KEY');
  expect(f.mock.calls[0][0]).toContain('symbol=MSFT&');
});

test('特殊字元會被編碼', async () => {
  const f = mockFetch([[/finnhub/, () => json(aapl)]]);
  await fetchUsQuote('BRK.B&x=1', 'KEY');
  expect(f.mock.calls[0][0]).toContain('symbol=BRK.B%26X%3D1&');
});

test('查不到時回傳 null', async () => {
  mockFetch([[/finnhub/, () => json({ c: 0, d: null, dp: null, h: 0, l: 0, o: 0, pc: 0, t: 0 })]]);
  expect(await fetchUsQuote('ZZZZ', 'KEY')).toBeNull();
});

test('429 時丟出 FINNHUB_RATE_LIMIT', async () => {
  mockFetch([[/finnhub/, () => new Response('limit', { status: 429 })]]);
  await expect(fetchUsQuote('AAPL', 'KEY')).rejects.toThrow('FINNHUB_RATE_LIMIT');
});

test('500 時丟出 FINNHUB_UNAVAILABLE', async () => {
  mockFetch([[/finnhub/, () => new Response('err', { status: 500 })]]);
  await expect(fetchUsQuote('AAPL', 'KEY')).rejects.toThrow('FINNHUB_UNAVAILABLE');
});

test('網路錯誤時丟出 FINNHUB_UNAVAILABLE', async () => {
  mockFetch([[/finnhub/, () => { throw new TypeError('network'); }]]);
  await expect(fetchUsQuote('AAPL', 'KEY')).rejects.toThrow('FINNHUB_UNAVAILABLE');
});
