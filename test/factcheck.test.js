import { test, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../src/ai/dispatch.js', () => ({ dispatchToDesktop: vi.fn() }));
vi.mock('../src/ai/cloud.js', () => ({ askCloud: vi.fn() }));
vi.mock('../src/factcheck/facts.js', () => ({ buildFacts: vi.fn() }));
vi.mock('../src/data/stocklist.js', async (orig) => ({ ...(await orig()), getStockList: vi.fn() }));

const { dispatchToDesktop } = await import('../src/ai/dispatch.js');
const { askCloud } = await import('../src/ai/cloud.js');
const { buildFacts } = await import('../src/factcheck/facts.js');
const { getStockList } = await import('../src/data/stocklist.js');
const { factcheck, MAX_TEXT } = await import('../src/commands/factcheck.js');

const env = { DISCORD_APPLICATION_ID: 'app1' };
const NOW = new Date('2026-11-18T02:00:00Z');
const OK = '{"fact":{"verdict":"correct","note":"營收確實創新高"},"logic":{"verdict":"flawed","note":"不代表會漲"}}';
const interaction = (content, extra = {}) => ({
  token: 'tok', guild_id: 'g1', channel_id: 'c1', member: { user: { id: '111' } },
  data: { name: '查證', type: 3, target_id: 'm1', resolved: { messages: { m1: { id: 'm1', channel_id: 'c1', content, author: { id: '222' } } } } },
  ...extra,
});
const sentText = (messages) => messages.find((m) => m.role === 'user').content.match(/<message>([\s\S]*)<\/message>/)[1];

beforeEach(() => {
  vi.resetAllMocks();
  getStockList.mockResolvedValue([{ code: '2330', name: '台積電', market: 'tse' }]);
  buildFacts.mockResolvedValue(['台積電(2330) 現價 1,050.00']);
  dispatchToDesktop.mockResolvedValue(false);
  askCloud.mockResolvedValue(OK);
});
afterEach(() => vi.useRealTimers());

test('MAX_TEXT 是 500', () => expect(MAX_TEXT).toBe(500));

test('桌機接下工作時回 handedOff，不呼叫線上模型', async () => {
  dispatchToDesktop.mockResolvedValue(true);
  await expect(factcheck(interaction('台積電營收創新高，所以下週一定漲'), env, NOW)).resolves.toEqual({ handedOff: true });
  expect(askCloud).not.toHaveBeenCalled();
  const [passedEnv, job] = dispatchToDesktop.mock.calls[0];
  expect(passedEnv).toBe(env);
  expect(job.applicationId).toBe('app1');
  expect(job.interactionToken).toBe('tok');
  expect(sentText(job.messages)).toBe('台積電營收創新高，所以下週一定漲');
  expect(job.card).toEqual({
    excerpt: '台積電營收創新高，所以下週一定漲',
    link: 'https://discord.com/channels/g1/c1/m1',
    facts: ['台積電(2330) 現價 1,050.00'],
  });
  expect(buildFacts).toHaveBeenCalledWith(env, [{ market: 'tw', code: '2330', twMarket: 'tse', name: '台積電' }], NOW);
});

test('桌機沒接時用線上模型，footer 註明額度限制', async () => {
  const res = await factcheck(interaction('台積電營收創新高，所以下週一定漲'), env, NOW);
  expect(res.embeds).toHaveLength(1);
  expect(res.embeds[0].footer.text).toBe('目前使用線上模型（有每日額度限制）・AI 判斷僅供參考');
  expect(res.embeds[0].fields[1].value).toBe('❌ 不成立 — 不代表會漲');
});

test('線上模型回傳格式不對時丟 AI_UNAVAILABLE', async () => {
  askCloud.mockResolvedValue('我覺得是對的');
  await expect(factcheck(interaction('x'), env, NOW)).rejects.toThrow('AI_UNAVAILABLE');
});

test('線上模型失敗時丟 AI_UNAVAILABLE', async () => {
  askCloud.mockRejectedValue(new Error('CLOUD_AI_UNAVAILABLE'));
  await expect(factcheck(interaction('x'), env, NOW)).rejects.toThrow('AI_UNAVAILABLE');
});

test('線上模型的等待時間扣掉前面花的時間', async () => {
  vi.useFakeTimers();
  buildFacts.mockImplementation(() => new Promise((r) => setTimeout(() => r([]), 15000)));
  const p = factcheck(interaction('x'), env, NOW);
  await vi.advanceTimersByTimeAsync(15000);
  await p;
  expect(askCloud.mock.calls[0][2]).toBe(12000);
});

test('沒花時間時線上模型最多等 18 秒', async () => {
  await factcheck(interaction('x'), env, NOW);
  expect(askCloud.mock.calls[0][2]).toBe(18000);
});

test('只有圖片（content 空字串）時回傳 error，不交工作', async () => {
  await expect(factcheck(interaction(''), env, NOW)).resolves.toEqual({ error: '這則訊息沒有文字可以查證' });
  expect(dispatchToDesktop).not.toHaveBeenCalled();
  expect(askCloud).not.toHaveBeenCalled();
});

test('只有空白時回傳 error', async () => {
  await expect(factcheck(interaction('  \n '), env, NOW)).resolves.toEqual({ error: '這則訊息沒有文字可以查證' });
});

test('超過 500 字時只送前 500 字', async () => {
  await factcheck(interaction('a'.repeat(600)), env, NOW);
  expect(sentText(askCloud.mock.calls[0][1])).toBe('a'.repeat(500));
});

test('台股清單掛掉時照常查證', async () => {
  getStockList.mockRejectedValue(new Error('STOCKLIST_UNAVAILABLE'));
  const res = await factcheck(interaction('台積電好強'), env, NOW);
  expect(res.embeds).toHaveLength(1);
  expect(buildFacts).toHaveBeenCalledWith(env, [], NOW);
});
