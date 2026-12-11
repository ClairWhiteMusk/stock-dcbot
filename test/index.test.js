import { test, expect, vi, beforeEach } from 'vitest';

vi.mock('discord-interactions', async (orig) => ({ ...(await orig()), verifyKey: vi.fn() }));
const { verifyKey } = await import('discord-interactions');
const { createWorker } = await import('../src/index.js');
const { mockFetch } = await import('./helpers.js');

const env = { DISCORD_GUILD_ID: 'g1', DISCORD_PUBLIC_KEY: 'pk', DISCORD_APPLICATION_ID: 'app' };
const req = (body) => new Request('https://bot.test/', {
  method: 'POST',
  headers: { 'X-Signature-Ed25519': 'sig', 'X-Signature-Timestamp': 'ts' },
  body: JSON.stringify(body),
});
// userId '333' 代表從別的伺服器來的請求
const cmd = (userId, name = 'tw') => ({ type: 2, token: 'tok', guild_id: userId === '333' ? 'other' : 'g1', member: { user: { id: userId } }, data: { name } });
const makeCtx = () => { const p = []; return { p, waitUntil: vi.fn((x) => p.push(x)) }; };

beforeEach(() => { vi.mocked(verifyKey).mockResolvedValue(true); vi.unstubAllGlobals(); });

test('簽章錯誤時回 401', async () => {
  vi.mocked(verifyKey).mockResolvedValue(false);
  const res = await createWorker({}).fetch(req({ type: 1 }), env, makeCtx());
  expect(res.status).toBe(401);
});

test('不是 POST 時回 405', async () => {
  const res = await createWorker({}).fetch(new Request('https://bot.test/'), env, makeCtx());
  expect(res.status).toBe(405);
});

test('PING 回 type 1', async () => {
  const res = await createWorker({}).fetch(req({ type: 1 }), env, makeCtx());
  expect(await res.json()).toEqual({ type: 1 });
});

test('別的伺服器的人收到只有自己看得到的無權限訊息', async () => {
  const res = await createWorker({ tw: vi.fn() }).fetch(req(cmd('333')), env, makeCtx());
  const body = await res.json();
  expect(body.type).toBe(4);
  expect(body.data.flags).toBe(64);
  expect(body.data.content).toContain('無權限');
});

test('私訊裡用不了', async () => {
  const handler = vi.fn();
  const res = await createWorker({ tw: handler }).fetch(
    req({ type: 2, token: 'tok', user: { id: '111' }, data: { name: 'tw' } }), env, makeCtx());
  expect((await res.json()).data.content).toContain('無權限');
  expect(handler).not.toHaveBeenCalled();
});

test('伺服器裡的人下指令時先回 type 5，再 PATCH 補上結果', async () => {
  const handler = vi.fn(async () => ({ embeds: [{ title: 'x' }] }));
  const f = mockFetch([[/discord\.com/, () => new Response(null, { status: 200 })]]);
  const ctx = makeCtx();
  const res = await createWorker({ tw: handler }).fetch(req(cmd('111')), env, ctx);
  expect((await res.json()).type).toBe(5);
  expect(ctx.waitUntil).toHaveBeenCalled();
  await Promise.all(ctx.p);
  const [url, init] = f.mock.calls[0];
  expect(url).toBe('https://discord.com/api/v10/webhooks/app/tok/messages/@original');
  expect(init.method).toBe('PATCH');
  expect(JSON.parse(init.body)).toEqual({ embeds: [{ title: 'x' }] });
});

test('未知指令回只有自己看得到的訊息', async () => {
  const res = await createWorker({}).fetch(req(cmd('111', 'nope')), env, makeCtx());
  const body = await res.json();
  expect(body.data.flags).toBe(64);
});

test('handler 回傳 error 時先刪掉原訊息，再送只有自己看得到的後續訊息', async () => {
  const f = mockFetch([[/discord\.com/, () => new Response(null, { status: 200 })]]);
  const ctx = makeCtx();
  await createWorker({ tw: async () => ({ error: '找不到「X」' }) }).fetch(req(cmd('111')), env, ctx);
  await Promise.all(ctx.p);
  const [u1, i1] = f.mock.calls[0];
  expect(u1).toBe('https://discord.com/api/v10/webhooks/app/tok/messages/@original');
  expect(i1.method).toBe('DELETE');
  const [u2, i2] = f.mock.calls[1];
  expect(u2).toBe('https://discord.com/api/v10/webhooks/app/tok');
  expect(i2.method).toBe('POST');
  expect(JSON.parse(i2.body)).toEqual({ content: '找不到「X」', flags: 64 });
});

test('刪除原訊息失敗時改成把錯誤寫進原訊息，不會什麼都沒有', async () => {
  const f = mockFetch([[/discord\.com/, (url, init) => new Response(null, { status: init.method === 'DELETE' ? 500 : 200 })]]);
  const ctx = makeCtx();
  await createWorker({ tw: async () => ({ error: '找不到「X」' }) }).fetch(req(cmd('111')), env, ctx);
  await Promise.all(ctx.p);
  expect(f.mock.calls.map((c) => c[1].method)).toEqual(['DELETE', 'PATCH']);
  expect(JSON.parse(f.mock.calls[1][1].body)).toEqual({ content: '找不到「X」' });
});

test('handler 丟出例外時送「查詢失敗」', async () => {
  const f = mockFetch([[/discord\.com/, () => new Response(null, { status: 200 })]]);
  const ctx = makeCtx();
  await createWorker({ tw: async () => { throw new Error('boom'); } }).fetch(req(cmd('111')), env, ctx);
  await Promise.all(ctx.p);
  expect(JSON.parse(f.mock.calls[1][1].body).content).toBe('查詢失敗，請稍後再試');
});

test('run() 遇到 TWSE_UNAVAILABLE 時送出只有自己看得到的對應訊息', async () => {
  const f = mockFetch([[/discord\.com/, () => new Response(null, { status: 200 })]]);
  const ctx = makeCtx();
  await createWorker({ tw: async () => { throw new Error('TWSE_UNAVAILABLE'); } }).fetch(req(cmd('111')), env, ctx);
  await Promise.all(ctx.p);
  expect(JSON.parse(f.mock.calls[1][1].body)).toEqual({ content: '證交所資料暫時無法取得', flags: 64 });
});

test('run() 遇到 FINNHUB_RATE_LIMIT 時提示一分鐘後再試', async () => {
  const f = mockFetch([[/discord\.com/, () => new Response(null, { status: 200 })]]);
  const ctx = makeCtx();
  await createWorker({ tw: async () => { throw new Error('FINNHUB_RATE_LIMIT'); } }).fetch(req(cmd('111')), env, ctx);
  await Promise.all(ctx.p);
  expect(JSON.parse(f.mock.calls[1][1].body).content).toBe('美股查詢太頻繁，請一分鐘後再試');
});

test('預設匯出的 worker 註冊了 tw、us、market', async () => {
  const { handlers } = await import('../src/index.js');
  expect(Object.keys(handlers)).toEqual(expect.arrayContaining(['tw', 'us', 'market']));
});

test('結果是 handedOff 時不更新也不刪除原訊息', async () => {
  const f = mockFetch([[/discord\.com/, () => new Response(null, { status: 200 })]]);
  const ctx = makeCtx();
  const res = await createWorker({ 查證: async () => ({ handedOff: true }) }).fetch(req(cmd('111', '查證')), env, ctx);
  expect((await res.json()).type).toBe(5);
  await Promise.all(ctx.p);
  expect(f).not.toHaveBeenCalled();
});

test('run() 遇到 AI_UNAVAILABLE 時送出 AI 暫時無法使用', async () => {
  const f = mockFetch([[/discord\.com/, () => new Response(null, { status: 200 })]]);
  const ctx = makeCtx();
  await createWorker({ 查證: async () => { throw new Error('AI_UNAVAILABLE'); } }).fetch(req(cmd('111', '查證')), env, ctx);
  await Promise.all(ctx.p);
  expect(JSON.parse(f.mock.calls[1][1].body)).toEqual({ content: 'AI 暫時無法使用，請稍後再試', flags: 64 });
});

test('預設匯出的 worker 註冊了查證', async () => {
  const { handlers } = await import('../src/index.js');
  expect(handlers['查證']).toBeTypeOf('function');
});

test('更新結果失敗時（例如卡片被 Discord 拒絕）改送只有自己看得到的查詢失敗', async () => {
  const f = mockFetch([[/discord\.com/, (url, init) => new Response(null, { status: init.method === 'PATCH' ? 400 : 200 })]]);
  const ctx = makeCtx();
  await createWorker({ tw: async () => ({ embeds: [{ title: 'x' }] }) }).fetch(req(cmd('111')), env, ctx);
  await Promise.all(ctx.p);
  expect(f.mock.calls.map((c) => c[1].method)).toEqual(['PATCH', 'DELETE', 'POST']);
  expect(JSON.parse(f.mock.calls[2][1].body)).toEqual({ content: '查詢失敗，請稍後再試', flags: 64 });
});

test('佇列裡的每個查證工作都交給 runCloudJob 處理並確認收到', async () => {
  const runCloudJob = vi.fn(async () => {});
  const worker = createWorker({}, { runCloudJob });
  const msgs = [{ body: { a: 1 }, ack: vi.fn() }, { body: { a: 2 }, ack: vi.fn() }];
  await worker.queue({ messages: msgs }, env);
  expect(runCloudJob.mock.calls.map((c) => c[1])).toEqual([{ a: 1 }, { a: 2 }]);
  expect(runCloudJob.mock.calls[0][0]).toBe(env);
  expect(msgs.every((m) => m.ack.mock.calls.length === 1)).toBe(true);
});

test('預設匯出的 worker 註冊了 ask', async () => {
  const { handlers } = await import('../src/index.js');
  const { ask } = await import('../src/commands/ask.js');
  expect(handlers.ask).toBe(ask);
});
