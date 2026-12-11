import { test, expect, vi, beforeEach, afterEach } from 'vitest';
import http from 'node:http';
import { createDesktopServer } from '../desktop/server.js';

const TOKEN = 'x'.repeat(32);
const OK = '{"fact":{"verdict":"correct","note":"營收確實創新高"},"logic":{"verdict":"flawed","note":"不代表會漲"}}';
const JOB = {
  applicationId: 'app1',
  interactionToken: 'tok',
  messages: [{ role: 'user', content: 'hi' }],
  card: { excerpt: '台積電營收創新高', link: 'https://discord.com/channels/g1/c1/m1', facts: [] },
};

const realFetch = globalThis.fetch;
let discord; // 送到 Discord 的請求
let upstreamCalls; // 模型上游收到的 body
let upstreamHandler; // (req, res, body) => void
let servers;
let discordStatus; // (method) => status

const listen = (server) => new Promise((r) => server.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${server.address().port}`)));

async function startUpstream() {
  const s = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      upstreamCalls.push({ url: req.url, body: JSON.parse(body || 'null') });
      upstreamHandler(req, res, body);
    });
  });
  servers.push(s);
  return listen(s);
}

async function startDesktop(opts) {
  let resolveDone;
  const done = new Promise((r) => (resolveDone = r));
  const s = createDesktopServer({ token: TOKEN, model: 'qwen3', onJobDone: resolveDone, ...opts });
  servers.push(s);
  return { url: await listen(s), done };
}

const post = (url, body, token = TOKEN, path = '/jobs') =>
  realFetch(url + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

const modelReply = (content) => (req, res) => {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ choices: [{ message: { content } }] }));
};

beforeEach(() => {
  discord = [];
  upstreamCalls = [];
  servers = [];
  discordStatus = () => 200;
  upstreamHandler = modelReply(OK);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (url, init) => {
    if (String(url).startsWith('https://discord.com')) {
      discord.push({ url: String(url), method: init.method, body: init.body ? JSON.parse(init.body) : undefined });
      return new Response(null, { status: discordStatus(init.method) });
    }
    return realFetch(url, init);
  });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const s of servers) { s.closeAllConnections(); await new Promise((r) => s.close(r)); }
});

test('正確 token 時回 202，背景問模型後 PATCH Discord，卡片 footer 是桌機', async () => {
  const upstream = await startUpstream();
  const { url, done } = await startDesktop({ upstream });
  const res = await post(url, JOB);
  expect(res.status).toBe(202);
  expect(await res.json()).toEqual({ accepted: true });
  expect(await done).toBe('ok');
  expect(upstreamCalls[0].url).toBe('/v1/chat/completions');
  expect(upstreamCalls[0].body).toMatchObject({ model: 'qwen3', messages: JOB.messages, stream: false });
  expect(discord).toHaveLength(1);
  expect(discord[0].method).toBe('PATCH');
  expect(discord[0].url).toBe('https://discord.com/api/v10/webhooks/app1/tok/messages/@original');
  const embed = discord[0].body.embeds[0];
  expect(embed.footer.text).toBe('由桌機模型判斷・AI 判斷僅供參考');
  expect(embed.fields[1].value).toBe('❌ 不成立 — 不代表會漲');
});

test('token 錯誤時回 401，上游沒收到請求', async () => {
  const upstream = await startUpstream();
  const { url } = await startDesktop({ upstream });
  expect((await post(url, JOB, 'y'.repeat(32))).status).toBe(401);
  expect((await post(url, JOB, 'short')).status).toBe(401);
  expect(upstreamCalls).toHaveLength(0);
});

test('沒帶 token 時回 401', async () => {
  const { url } = await startDesktop({ upstream: await startUpstream() });
  expect((await post(url, JOB, null)).status).toBe(401);
});

test('路徑不對或 GET 時回 404', async () => {
  const { url } = await startDesktop({ upstream: await startUpstream() });
  expect((await post(url, JOB, TOKEN, '/v1/chat/completions')).status).toBe(404);
  expect((await realFetch(url + '/jobs')).status).toBe(404);
});

test('body 超過 64KB 時回 413', async () => {
  const { url } = await startDesktop({ upstream: await startUpstream() });
  const big = { ...JOB, messages: [{ role: 'user', content: 'a'.repeat(70 * 1024) }] };
  expect((await post(url, big)).status).toBe(413);
  expect(upstreamCalls).toHaveLength(0);
});

test('job 缺欄位或不是 JSON 時回 400', async () => {
  const { url } = await startDesktop({ upstream: await startUpstream() });
  expect((await post(url, { ...JOB, interactionToken: undefined })).status).toBe(400);
  expect((await post(url, { ...JOB, messages: 'hi' })).status).toBe(400);
  expect((await post(url, { ...JOB, card: null })).status).toBe(400);
  expect((await post(url, '{壞掉')).status).toBe(400);
});

test('工作數達上限時回 503', async () => {
  upstreamHandler = () => {}; // 上游不回應
  const { url, done } = await startDesktop({ upstream: await startUpstream(), maxJobs: 1, timeoutMs: 300 });
  expect((await post(url, JOB)).status).toBe(202);
  expect((await post(url, JOB)).status).toBe(503);
  expect(await done).toBe('failed');
});

test('模型回傳格式不對時送出只有自己看得到的失敗訊息', async () => {
  upstreamHandler = modelReply('我覺得是對的');
  const { url, done } = await startDesktop({ upstream: await startUpstream() });
  await post(url, JOB);
  expect(await done).toBe('failed');
  expect(discord.map((d) => d.method)).toEqual(['DELETE', 'POST']);
  expect(discord[1].url).toBe('https://discord.com/api/v10/webhooks/app1/tok');
  expect(discord[1].body).toEqual({ content: '桌機模型判斷失敗，請再試一次', flags: 64 });
});

test('上游回 500 時送出失敗訊息', async () => {
  upstreamHandler = (req, res) => { res.writeHead(500); res.end('boom'); };
  const { url, done } = await startDesktop({ upstream: await startUpstream() });
  await post(url, JOB);
  expect(await done).toBe('failed');
  expect(discord[1].body.content).toBe('桌機模型判斷失敗，請再試一次');
});

test('上游連不到時送出失敗訊息', async () => {
  const closed = http.createServer();
  const dead = await listen(closed);
  await new Promise((r) => closed.close(r));
  const { url, done } = await startDesktop({ upstream: dead });
  await post(url, JOB);
  expect(await done).toBe('failed');
  expect(discord[1].body.content).toBe('桌機模型判斷失敗，請再試一次');
});

test('模型逾時時送出失敗訊息', async () => {
  upstreamHandler = () => {};
  const { url, done } = await startDesktop({ upstream: await startUpstream(), timeoutMs: 200 });
  await post(url, JOB);
  expect(await done).toBe('failed');
  expect(discord[1].body.content).toBe('桌機模型判斷失敗，請再試一次');
});

test('log 不包含訊息內容和權杖', async () => {
  const { url, done } = await startDesktop({ upstream: await startUpstream() });
  await post(url, JOB);
  await done;
  const logged = console.log.mock.calls.flat().join(' ');
  expect(logged).toMatch(/ok/);
  expect(logged).not.toContain('tok');
  expect(logged).not.toContain('台積電');
});

test('Discord 拒絕更新卡片時當作失敗，改送失敗訊息', async () => {
  discordStatus = (method) => (method === 'PATCH' ? 400 : 200);
  const { url, done } = await startDesktop({ upstream: await startUpstream() });
  await post(url, JOB);
  expect(await done).toBe('failed');
  expect(discord.map((d) => d.method)).toEqual(['PATCH', 'DELETE', 'POST']);
  expect(discord[2].body).toEqual({ content: '桌機模型判斷失敗，請再試一次', flags: 64 });
});
