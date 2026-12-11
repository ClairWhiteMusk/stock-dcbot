import { test, expect, vi, beforeEach } from 'vitest';

vi.mock('../src/data/twse.js', () => ({ fetchTwQuotes: vi.fn() }));
vi.mock('../src/data/finnhub.js', () => ({ fetchUsQuote: vi.fn() }));
vi.mock('../src/data/stocklist.js', async (orig) => ({ ...(await orig()), getStockList: vi.fn() }));

const { fetchTwQuotes } = await import('../src/data/twse.js');
const { fetchUsQuote } = await import('../src/data/finnhub.js');
const { getStockList } = await import('../src/data/stocklist.js');
const { tw } = await import('../src/commands/tw.js');
const { us } = await import('../src/commands/us.js');
const { market } = await import('../src/commands/market.js');
const { COMMANDS } = await import('../src/commands/definitions.js');

const NOW = new Date('2026-11-18T02:00:00Z');
const env = { FINNHUB_API_KEY: 'KEY', STOCK_KV: {} };
const opt = (name, value) => ({ data: { name, options: [{ name: 'symbol', type: 3, value }] } });
const q = (symbol, name, market = 'tw', change = 1) =>
  ({ symbol, name, price: 100, change, changePercent: 1, volume: null, time: null, noTrade: false, market });
const LIST = [
  { code: '2330', name: '台積電', market: 'tse' },
  { code: '00878', name: '國泰永續高股息', market: 'tse' },
  { code: '0056', name: '元大高股息', market: 'tse' },
];

beforeEach(() => {
  vi.mocked(getStockList).mockResolvedValue(LIST);
  vi.mocked(fetchTwQuotes).mockReset();
  vi.mocked(fetchUsQuote).mockReset();
});

test('/tw 2330 回傳一張 embed', async () => {
  vi.mocked(fetchTwQuotes).mockResolvedValue([q('2330', '台積電')]);
  const r = await tw(opt('tw', '2330'), env, NOW);
  expect(fetchTwQuotes).toHaveBeenCalledWith([{ code: '2330', market: 'tse' }]);
  expect(r.embeds).toHaveLength(1);
  expect(r.embeds[0].title).toBe('台積電 (2330)');
});

test('/tw 找不到時回傳 error', async () => {
  expect(await tw(opt('tw', '9999'), env, NOW)).toEqual({ error: '找不到「9999」' });
});

test('/tw 清單有但 MIS 沒回傳時也算找不到', async () => {
  vi.mocked(fetchTwQuotes).mockResolvedValue([]);
  expect(await tw(opt('tw', '2330'), env, NOW)).toEqual({ error: '找不到「2330」' });
});

test('/tw 多檔候選時 error 列出代號', async () => {
  const r = await tw(opt('tw', '高股息'), env, NOW);
  expect(r.error).toBe('找到多檔，請用代號查：\n0056 元大高股息\n00878 國泰永續高股息');
});

test('/us aapl 回傳一張 embed', async () => {
  vi.mocked(fetchUsQuote).mockResolvedValue(q('AAPL', 'AAPL', 'us'));
  const r = await us(opt('us', 'aapl'), env, NOW);
  expect(fetchUsQuote).toHaveBeenCalledWith('aapl', 'KEY');
  expect(r.embeds[0].title).toBe('AAPL');
});

test('/us 找不到時回傳 error（代號轉大寫）', async () => {
  vi.mocked(fetchUsQuote).mockResolvedValue(null);
  expect(await us(opt('us', 'zzzz'), env, NOW)).toEqual({ error: '找不到「ZZZZ」' });
});

const twIdx = [q('t00', '發行量加權股價指數'), q('o00', '櫃買指數')];
const etf = (s) => q(s, s, 'us');

test('/market 兩邊都成功時列出 5 行', async () => {
  vi.mocked(fetchTwQuotes).mockResolvedValue(twIdx);
  vi.mocked(fetchUsQuote).mockImplementation(async (s) => etf(s));
  const r = await market({ data: { name: 'market' } }, env, NOW);
  expect(fetchTwQuotes).toHaveBeenCalledWith([{ code: 't00', market: 'tse' }, { code: 'o00', market: 'otc' }]);
  expect(fetchUsQuote.mock.calls.map((c) => c[0])).toEqual(['DIA', 'QQQ', 'SPY']);
  expect(r.embeds[0].title).toBe('大盤總覽');
  expect(r.embeds[0].description.split('\n')).toHaveLength(5);
});

test('/market 台股失敗時仍顯示美股，並加註台股無法取得', async () => {
  vi.mocked(fetchTwQuotes).mockRejectedValue(new Error('TWSE_UNAVAILABLE'));
  vi.mocked(fetchUsQuote).mockImplementation(async (s) => etf(s));
  const lines = (await market({ data: { name: 'market' } }, env, NOW)).embeds[0].description.split('\n');
  expect(lines).toHaveLength(4);
  expect(lines[3]).toBe('台股資料暫時無法取得');
});

test('/market footer 同時有市場狀態和 ETF 說明', async () => {
  vi.mocked(fetchTwQuotes).mockResolvedValue(twIdx);
  vi.mocked(fetchUsQuote).mockImplementation(async (s) => etf(s));
  const footer = (await market({ data: { name: 'market' } }, env, NOW)).embeds[0].footer.text;
  expect(footer).toBe('台股 盤中｜美股 已收盤\n美股以 ETF 代表：DIA＝道瓊、QQQ＝那斯達克、SPY＝S&P 500');
});

test('/market 美股其中一檔失敗時加註美股無法取得', async () => {
  vi.mocked(fetchTwQuotes).mockResolvedValue(twIdx);
  vi.mocked(fetchUsQuote).mockImplementation(async (s) => { if (s === 'QQQ') throw new Error('FINNHUB_RATE_LIMIT'); return etf(s); });
  const lines = (await market({ data: { name: 'market' } }, env, NOW)).embeds[0].description.split('\n');
  expect(lines).toHaveLength(5);
  expect(lines[4]).toBe('美股資料暫時無法取得');
});

test('/market 兩邊都失敗時回傳 error', async () => {
  vi.mocked(fetchTwQuotes).mockRejectedValue(new Error('TWSE_UNAVAILABLE'));
  vi.mocked(fetchUsQuote).mockRejectedValue(new Error('FINNHUB_UNAVAILABLE'));
  expect((await market({ data: { name: 'market' } }, env, NOW)).error).toBe('大盤資料暫時無法取得，請稍後再試');
});

test('指令定義包含五個斜線指令和訊息指令「查證」，watch 有三個 subcommand', () => {
  expect(COMMANDS.map((c) => c.name)).toEqual(['tw', 'us', 'market', 'watch', 'ask', '查證']);
  expect(COMMANDS.at(-1)).toEqual({ name: '查證', type: 3 });
  const watch = COMMANDS.find((c) => c.name === 'watch');
  expect(watch.options.map((o) => [o.name, o.type])).toEqual([['add', 1], ['remove', 1], ['list', 1]]);
  expect(COMMANDS.find((c) => c.name === 'tw').options[0]).toMatchObject({ name: 'symbol', type: 3, required: true });
});

test('/ask 指令有必填、最多 300 字的 question', () => {
  const ask = COMMANDS.find((c) => c.name === 'ask');
  expect(ask.description).toBe('問 AI 問題（會先查報價和搜尋網路）');
  expect(ask.options).toEqual([{ name: 'question', description: expect.any(String), type: 3, required: true, max_length: 300 }]);
});
