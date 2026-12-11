import { test, expect, vi, beforeEach } from 'vitest';

vi.mock('../src/ai/dispatch.js', () => ({ dispatchToDesktop: vi.fn() }));
vi.mock('../src/factcheck/facts.js', () => ({ buildFacts: vi.fn() }));
vi.mock('../src/data/stocklist.js', async (orig) => ({ ...(await orig()), getStockList: vi.fn() }));
vi.mock('../src/ai/quota.js', () => ({ takeAskQuota: vi.fn() }));

const { dispatchToDesktop } = await import('../src/ai/dispatch.js');
const { buildFacts } = await import('../src/factcheck/facts.js');
const { getStockList } = await import('../src/data/stocklist.js');
const { takeAskQuota } = await import('../src/ai/quota.js');
const { ask } = await import('../src/commands/ask.js');

let env;
const NOW = new Date('2026-12-12T02:00:00Z');
const interaction = (question) => ({
  token: 'tok', guild_id: 'g1', channel_id: 'c1', member: { user: { id: '111' } },
  data: { name: 'ask', type: 1, options: [{ name: 'question', type: 3, value: question }] },
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  getStockList.mockResolvedValue([{ code: '2330', name: '台積電', market: 'tse' }]);
  buildFacts.mockResolvedValue(['台積電(2330) 現價 1,050.00']);
  dispatchToDesktop.mockResolvedValue(false);
  takeAskQuota.mockResolvedValue(true);
  env = { DISCORD_APPLICATION_ID: 'app1', FACTCHECK_QUEUE: { send: vi.fn(async () => {}) } };
});

test('桌機收下：不扣額度、不進佇列', async () => {
  dispatchToDesktop.mockResolvedValue(true);
  await expect(ask(interaction('台積電適合存股嗎'), env, NOW)).resolves.toEqual({ handedOff: true });
  expect(takeAskQuota).not.toHaveBeenCalled();
  expect(env.FACTCHECK_QUEUE.send).not.toHaveBeenCalled();
  const [, job] = dispatchToDesktop.mock.calls[0];
  expect(job).toMatchObject({ kind: 'ask', applicationId: 'app1', interactionToken: 'tok', query: '台積電適合存股嗎' });
  expect(job.messages.at(-1).content).toContain('<question>台積電適合存股嗎</question>');
  expect(buildFacts).toHaveBeenCalledWith(env, [{ market: 'tw', code: '2330', twMarket: 'tse', name: '台積電' }], NOW);
});

test('桌機沒收：扣額度後放進佇列，工作含 kind ask 和 query', async () => {
  await expect(ask(interaction('台積電適合存股嗎'), env, NOW)).resolves.toEqual({ handedOff: true });
  expect(takeAskQuota).toHaveBeenCalledWith(env, NOW);
  const job = env.FACTCHECK_QUEUE.send.mock.calls[0][0];
  expect(job).toMatchObject({ kind: 'ask', query: '台積電適合存股嗎', card: { question: '台積電適合存股嗎', facts: ['台積電(2330) 現價 1,050.00'] } });
  expect(job).toEqual(dispatchToDesktop.mock.calls[0][1]);
});

test('額度用完：回錯誤，不進佇列', async () => {
  takeAskQuota.mockResolvedValue(false);
  await expect(ask(interaction('q'), env, NOW)).resolves.toEqual({ error: '今天的線上額度用完了，等桌機開機再問' });
  expect(env.FACTCHECK_QUEUE.send).not.toHaveBeenCalled();
});

test('佇列 send 失敗：丟 AI_UNAVAILABLE', async () => {
  env.FACTCHECK_QUEUE.send.mockRejectedValue(new Error('down'));
  await expect(ask(interaction('q'), env, NOW)).rejects.toThrow('AI_UNAVAILABLE');
});

test('問題空白：回錯誤', async () => {
  await expect(ask(interaction('   '), env, NOW)).resolves.toEqual({ error: '請輸入問題' });
  expect(dispatchToDesktop).not.toHaveBeenCalled();
});

test('股票清單失敗時照樣處理', async () => {
  getStockList.mockRejectedValue(new Error('STOCKLIST_UNAVAILABLE'));
  await expect(ask(interaction('q'), env, NOW)).resolves.toEqual({ handedOff: true });
});
