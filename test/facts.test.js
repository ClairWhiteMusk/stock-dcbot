import { test, expect, vi, beforeEach } from 'vitest';

vi.mock('../src/data/twse.js', () => ({ fetchTwQuotes: vi.fn() }));
vi.mock('../src/data/finnhub.js', () => ({ fetchUsQuote: vi.fn() }));

const { fetchTwQuotes } = await import('../src/data/twse.js');
const { fetchUsQuote } = await import('../src/data/finnhub.js');
const { buildFacts } = await import('../src/factcheck/facts.js');

const env = { FINNHUB_API_KEY: 'k' };
const TW_OPEN = new Date('2026-11-18T02:00:00Z'); // 週三台北 10:00，美股休市
const TSMC = { market: 'tw', code: '2330', twMarket: 'tse', name: '台積電' };
const twQuote = (over = {}) => ({ symbol: '2330', name: '台積電', price: 1050, change: 15, changePercent: 1.45, noTrade: false, estimated: false, market: 'tw', ...over });
const usQuote = (over = {}) => ({ symbol: 'AAPL', name: 'AAPL', price: 230.5, change: -1.2, changePercent: -0.52, noTrade: false, market: 'us', ...over });

beforeEach(() => vi.resetAllMocks());

test('台股整理成一行事實', async () => {
  fetchTwQuotes.mockResolvedValue([twQuote()]);
  expect(await buildFacts(env, [TSMC], TW_OPEN)).toEqual(['台積電(2330) 現價 1,050.00，今日 +15.00（+1.45%），盤中']);
  expect(fetchTwQuotes).toHaveBeenCalledWith([{ code: '2330', market: 'tse' }]);
});

test('美股名稱等於代號時只寫一次，休市寫已收盤', async () => {
  fetchUsQuote.mockResolvedValue(usQuote());
  expect(await buildFacts(env, [{ market: 'us', code: 'AAPL' }], TW_OPEN)).toEqual(['AAPL 現價 230.50，今日 -1.20（-0.52%），已收盤']);
  expect(fetchUsQuote).toHaveBeenCalledWith('AAPL', 'k');
});

test('查不到的美股略過', async () => {
  fetchUsQuote.mockResolvedValue(null);
  expect(await buildFacts(env, [{ market: 'us', code: 'ZZZZ' }], TW_OPEN)).toEqual([]);
});

test('台股整批失敗時不丟錯，美股照常', async () => {
  fetchTwQuotes.mockRejectedValue(new Error('TWSE_UNAVAILABLE'));
  fetchUsQuote.mockResolvedValue(usQuote());
  const facts = await buildFacts(env, [TSMC, { market: 'us', code: 'AAPL' }], TW_OPEN);
  expect(facts).toHaveLength(1);
  expect(facts[0]).toMatch(/^AAPL/);
});

test('尚無成交時狀態寫今日尚無成交', async () => {
  fetchTwQuotes.mockResolvedValue([twQuote({ change: 0, changePercent: 0, noTrade: true })]);
  expect((await buildFacts(env, [TSMC], TW_OPEN))[0]).toMatch(/今日 \+0\.00（\+0\.00%），今日尚無成交$/);
});

test('估計價時狀態寫盤中估計價', async () => {
  fetchTwQuotes.mockResolvedValue([twQuote({ estimated: true })]);
  expect((await buildFacts(env, [TSMC], TW_OPEN))[0]).toMatch(/盤中估計價$/);
});

test('沒有股票時不發請求', async () => {
  expect(await buildFacts(env, [], TW_OPEN)).toEqual([]);
  expect(fetchTwQuotes).not.toHaveBeenCalled();
});
