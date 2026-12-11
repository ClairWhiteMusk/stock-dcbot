// 桌機程式：接收機器人交來的查證／問答工作，問本機模型（有設定 SearXNG 時可以上網搜尋），再直接更新 Discord 上的「思考中…」。
// 只用 Node.js 內建模組和 repo 裡的共用模組，clone 下來就能執行：node desktop/server.js
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { jobKind, renderJob, failedMessage } from '../src/ai/jobs.js';
import { editOriginal, sendEphemeralFollowup } from '../src/discord.js';
import { searchSearxng } from './search.js';
import { runWithSearch } from './toolloop.js';

const MAX_BODY = 64 * 1024;
const JOB_PATHS = ['/jobs', '/v2/jobs']; // /jobs 是舊版機器人用的

function tokenMatches(header, token) {
  const expected = Buffer.from(`Bearer ${token}`);
  const given = Buffer.from(header ?? '');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function validJob(job) {
  return (
    job && typeof job === 'object' &&
    typeof job.applicationId === 'string' && job.applicationId &&
    typeof job.interactionToken === 'string' && job.interactionToken &&
    Array.isArray(job.messages) &&
    job.card && typeof job.card === 'object'
  );
}

function reply(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

// 讀完整個 body；超過上限時繼續讀完但丟掉內容，回傳 null
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size <= MAX_BODY) chunks.push(c);
    });
    req.on('end', () => resolve(size > MAX_BODY ? null : Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// 問模型一次，回傳 choices[0].message（可能帶 tool_calls）；HTTP 錯誤的 Error 帶 status
async function chatOnce({ upstream, model }, { messages, tools, timeoutMs }) {
  const body = { model, messages, temperature: 0.2, stream: false };
  if (tools) body.tools = tools;
  const res = await fetch(`${upstream.replace(/\/+$/, '')}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw Object.assign(new Error(`模型回應 ${res.status}`), { status: res.status });
  const data = await res.json();
  return data?.choices?.[0]?.message ?? {};
}

export function createDesktopServer({ token, upstream, model, searxngUrl, timeoutMs = 300000, maxJobs = 2, onJobDone }) {
  let active = 0;

  const chat = (req) => chatOnce({ upstream, model }, req);

  async function answer(job, kind, deadline) {
    if (!searxngUrl) {
      const reply = await chat({ messages: job.messages, timeoutMs: Math.max(1, deadline - Date.now()) });
      return { raw: reply.content, search: { status: 'none', results: [] } };
    }
    return runWithSearch({
      chat,
      search: (q) => searchSearxng(searxngUrl, q),
      messages: job.messages,
      kind,
      query: typeof job.query === 'string' ? job.query : '',
      deadline,
    });
  }

  async function runJob(job) {
    const started = Date.now();
    const kind = jobKind(job);
    const env = { DISCORD_APPLICATION_ID: job.applicationId };
    const interaction = { token: job.interactionToken };
    let outcome = 'failed';
    let reason = '';
    let searchStatus = 'none';
    try {
      const { raw, search } = await answer(job, kind, started + timeoutMs);
      searchStatus = search.status;
      const card = renderJob(job, raw, 'local', search);
      if (!card) throw new Error('模型回傳的格式無法解析');
      if (!(await editOriginal(env, interaction, { embeds: [card] }))) {
        throw new Error('Discord 拒絕更新');
      }
      outcome = 'ok';
    } catch (err) {
      reason = err?.name === 'TimeoutError' ? '逾時' : (err?.message ?? String(err));
      await sendEphemeralFollowup(env, interaction, failedMessage(kind, 'local')).catch(() => {});
    } finally {
      active -= 1;
      const secs = ((Date.now() - started) / 1000).toFixed(1);
      console.log(`${new Date().toISOString()} ${kind} ${outcome} ${secs}s 搜尋:${searchStatus}${reason ? ` (${reason})` : ''}`);
      onJobDone?.(outcome);
    }
  }

  return http.createServer(async (req, res) => {
    if (req.method !== 'POST' || !JOB_PATHS.includes(req.url)) {
      req.resume();
      return reply(res, 404, { error: 'not found' });
    }
    if (!tokenMatches(req.headers.authorization, token)) {
      req.resume();
      return reply(res, 401, { error: 'unauthorized' });
    }
    let raw;
    try {
      raw = await readBody(req);
    } catch {
      return reply(res, 400, { error: 'bad request' });
    }
    if (raw === null) return reply(res, 413, { error: 'too large' });
    let job;
    try {
      job = JSON.parse(raw);
    } catch {
      return reply(res, 400, { error: 'invalid json' });
    }
    if (!validJob(job) || !jobKind(job)) return reply(res, 400, { error: 'invalid job' });
    if (active >= maxJobs) return reply(res, 503, { error: 'busy' });

    active += 1;
    reply(res, 202, { accepted: true });
    runJob(job);
  });
}

// 直接執行時從環境變數讀設定
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const token = process.env.PROXY_TOKEN ?? '';
  const model = process.env.LOCAL_AI_MODEL ?? '';
  const upstream = process.env.UPSTREAM_URL || 'http://127.0.0.1:11434';
  const port = Number(process.env.PORT || 11500);
  const searxngUrl = process.env.SEARXNG_URL || '';
  if (token.length < 24) {
    console.error('請設定 PROXY_TOKEN（至少 24 個字元）');
    process.exit(1);
  }
  if (!model) {
    console.error('請設定 LOCAL_AI_MODEL（模型名稱，例如 qwen3:30b）');
    process.exit(1);
  }
  createDesktopServer({ token, upstream, model, searxngUrl }).listen(port, '127.0.0.1', () => {
    const searchNote = searxngUrl ? `，搜尋 ${searxngUrl}` : '，未設定 SEARXNG_URL（不搜尋網路）';
    console.log(`查證桌機程式已啟動：http://127.0.0.1:${port}，模型 ${model}，上游 ${upstream}${searchNote}`);
    if (searxngUrl) {
      searchSearxng(searxngUrl, 'test')
        .then((r) => console.log(`SearXNG 試搜成功（${r.length} 筆結果）`))
        .catch((err) => console.warn(`SearXNG 試搜失敗（${err.message}），請確認網址和 settings.yml 的 search.formats 有 json`));
    }
  });
}
