import { test, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../src/ai/dispatch.js', () => ({ dispatchToDesktop: vi.fn() }));
vi.mock('../src/factcheck/facts.js', () => ({ buildFacts: vi.fn() }));
vi.mock('../src/data/stocklist.js', async (orig) => ({ ...(await orig()), getStockList: vi.fn() }));

const { dispatchToDesktop } = await import('../src/ai/dispatch.js');
const { buildFacts } = await import('../src/factcheck/facts.js');
const { getStockList } = await import('../src/data/stocklist.js');
const { factcheck, MAX_TEXT } = await import('../src/commands/factcheck.js');

let env;
const NOW = new Date('2026-11-18T02:00:00Z');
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
  env = { DISCORD_APPLICATION_ID: 'app1', FACTCHECK_QUEUE: { send: vi.fn(async () => {}) } };
});
afterEach(() => vi.useRealTimers());

test('MAX_TEXT 是 500', () => expect(MAX_TEXT).toBe(500));

test('桌機接下工作時回 handedOff，不呼叫線上模型', async () => {
  dispatchToDesktop.mockResolvedValue(true);
  await expect(factcheck(interaction('台積電營收創新高，所以下週一定漲'), env, NOW)).resolves.toEqual({ handedOff: true });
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

test('桌機沒接時把同一份工作放進線上模型的佇列，回 handedOff', async () => {
  const res = await factcheck(interaction('台積電營收創新高，所以下週一定漲'), env, NOW);
  expect(res).toEqual({ handedOff: true });
  expect(env.FACTCHECK_QUEUE.send).toHaveBeenCalledTimes(1);
  expect(env.FACTCHECK_QUEUE.send.mock.calls[0][0]).toEqual(dispatchToDesktop.mock.calls[0][1]);
});

test('桌機接下工作時不放進佇列', async () => {
  dispatchToDesktop.mockResolvedValue(true);
  await factcheck(interaction('x'), env, NOW);
  expect(env.FACTCHECK_QUEUE.send).not.toHaveBeenCalled();
});

test('佇列放不進去時丟 AI_UNAVAILABLE', async () => {
  env.FACTCHECK_QUEUE.send.mockRejectedValue(new Error('queue down'));
  await expect(factcheck(interaction('x'), env, NOW)).rejects.toThrow('AI_UNAVAILABLE');
});

test('只有圖片（content 空字串）時回傳 error，不交工作', async () => {
  await expect(factcheck(interaction(''), env, NOW)).resolves.toEqual({ error: '這則訊息沒有文字可以查證' });
  expect(dispatchToDesktop).not.toHaveBeenCalled();
});

test('只有空白時回傳 error', async () => {
  await expect(factcheck(interaction('  \n '), env, NOW)).resolves.toEqual({ error: '這則訊息沒有文字可以查證' });
});

test('超過 500 字時只送前 500 字', async () => {
  await factcheck(interaction('a'.repeat(600)), env, NOW);
  expect(sentText(env.FACTCHECK_QUEUE.send.mock.calls[0][0].messages)).toBe('a'.repeat(500));
});

test('台股清單掛掉時照常查證', async () => {
  getStockList.mockRejectedValue(new Error('STOCKLIST_UNAVAILABLE'));
  await expect(factcheck(interaction('台積電好強'), env, NOW)).resolves.toEqual({ handedOff: true });
  expect(buildFacts).toHaveBeenCalledWith(env, [], NOW);
});

test('送出的工作帶 kind factcheck 和 query（截斷後的文字）', async () => {
  const long = '台'.repeat(600);
  await factcheck(interaction(long), env, NOW);
  const job = env.FACTCHECK_QUEUE.send.mock.calls[0][0];
  expect(job.kind).toBe('factcheck');
  expect(job.query).toBe('台'.repeat(500));
});
