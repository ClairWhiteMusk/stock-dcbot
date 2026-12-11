import { test, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../src/ai/cloud.js', () => ({ askCloud: vi.fn() }));
const { askCloud } = await import('../src/ai/cloud.js');
const { runCloudJob } = await import('../src/factcheck/cloudjob.js');
const { mockFetch } = await import('./helpers.js');

const OK = '{"fact":{"verdict":"correct","note":"營收確實創新高"},"logic":{"verdict":"flawed","note":"不代表會漲"}}';
const env = { DISCORD_APPLICATION_ID: 'app1' };
const JOB = {
  applicationId: 'app1',
  interactionToken: 'tok',
  messages: [{ role: 'user', content: 'hi' }],
  card: { excerpt: '台積電營收創新高', link: 'https://discord.com/channels/g1/c1/m1', facts: [] },
};
let discordStatus;
let f;

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  askCloud.mockResolvedValue(OK);
  discordStatus = () => 200;
  f = mockFetch([[/discord\.com/, (url, init) => new Response(null, { status: discordStatus(init.method) })]]);
});
afterEach(() => vi.unstubAllGlobals());

const calls = () => f.mock.calls.map(([url, init]) => ({ url, method: init.method, body: init.body ? JSON.parse(init.body) : undefined }));

test('成功時用線上模型的結果更新原訊息，footer 註明額度限制', async () => {
  await runCloudJob(env, JOB);
  expect(askCloud).toHaveBeenCalledWith(env, JOB.messages);
  const [patch] = calls();
  expect(patch.method).toBe('PATCH');
  expect(patch.url).toBe('https://discord.com/api/v10/webhooks/app1/tok/messages/@original');
  expect(patch.body.embeds[0].footer.text).toBe('目前使用線上模型（有每日額度限制）・未搜尋網路・AI 判斷僅供參考');
  expect(patch.body.embeds[0].fields[1].value).toBe('❌ 不成立 — 不代表會漲');
});

test('線上模型失敗時送只有自己看得到的 AI 暫時無法使用', async () => {
  askCloud.mockRejectedValue(new Error('CLOUD_AI_UNAVAILABLE'));
  await runCloudJob(env, JOB);
  expect(calls().map((c) => c.method)).toEqual(['DELETE', 'POST']);
  expect(calls()[1].body).toEqual({ content: 'AI 暫時無法使用，請稍後再試', flags: 64 });
});

test('線上模型回傳格式不對時也送錯誤訊息', async () => {
  askCloud.mockResolvedValue('我覺得是對的');
  await runCloudJob(env, JOB);
  expect(calls()[1].body.content).toBe('AI 暫時無法使用，請稍後再試');
});

test('Discord 拒絕更新卡片時送錯誤訊息', async () => {
  discordStatus = (m) => (m === 'PATCH' ? 400 : 200);
  await runCloudJob(env, JOB);
  expect(calls().map((c) => c.method)).toEqual(['PATCH', 'DELETE', 'POST']);
});

test('連錯誤訊息都送不出去時不丟錯', async () => {
  askCloud.mockRejectedValue(new Error('x'));
  f.mockImplementation(async () => { throw new TypeError('network'); });
  await expect(runCloudJob(env, JOB)).resolves.toBeUndefined();
});

test('ask 工作做成回答卡片', async () => {
  askCloud.mockResolvedValue('{"answer":"好"}');
  await runCloudJob(env, { ...JOB, kind: 'ask', card: { question: 'q', facts: [] } });
  const patch = calls().find((c) => c.method === 'PATCH');
  expect(patch.body.embeds[0].title).toBe('💬 q');
  expect(patch.body.embeds[0].description).toBe('好');
});
