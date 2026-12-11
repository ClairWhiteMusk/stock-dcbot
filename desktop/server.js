// 桌機程式：接收機器人交來的查證工作，問本機模型，再直接更新 Discord 上的「思考中…」。
// 只用 Node.js 內建模組和 repo 裡的共用模組，clone 下來就能執行：node desktop/server.js
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parseVerdict } from '../src/ai/prompt.js';
import { buildCard } from '../src/factcheck/card.js';
import { editOriginal, sendEphemeralFollowup } from '../src/discord.js';

const MAX_BODY = 64 * 1024;
const FAILED_MESSAGE = '桌機模型判斷失敗，請再試一次';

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

async function askModel({ upstream, model, timeoutMs }, messages) {
  const res = await fetch(`${upstream.replace(/\/+$/, '')}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, messages, temperature: 0.2, stream: false }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`模型回應 ${res.status}`);
  const data = await res.json();
  return data?.choices?.[0]?.message?.content;
}

export function createDesktopServer({ token, upstream, model, timeoutMs = 300000, maxJobs = 2, onJobDone }) {
  let active = 0;

  async function runJob(job) {
    const started = Date.now();
    const env = { DISCORD_APPLICATION_ID: job.applicationId };
    const interaction = { token: job.interactionToken };
    let outcome = 'failed';
    let reason = '';
    try {
      const result = parseVerdict(await askModel({ upstream, model, timeoutMs }, job.messages));
      if (!result) throw new Error('模型回傳的格式無法解析');
      if (!(await editOriginal(env, interaction, { embeds: [buildCard(result, job.card, 'local')] }))) {
        throw new Error('Discord 拒絕更新');
      }
      outcome = 'ok';
    } catch (err) {
      reason = err?.name === 'TimeoutError' ? '逾時' : (err?.message ?? String(err));
      await sendEphemeralFollowup(env, interaction, FAILED_MESSAGE).catch(() => {});
    } finally {
      active -= 1;
      const secs = ((Date.now() - started) / 1000).toFixed(1);
      console.log(`${new Date().toISOString()} ${outcome} ${secs}s${reason ? ` (${reason})` : ''}`);
      onJobDone?.(outcome);
    }
  }

  return http.createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/jobs') {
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
    if (!validJob(job)) return reply(res, 400, { error: 'invalid job' });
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
  if (token.length < 24) {
    console.error('請設定 PROXY_TOKEN（至少 24 個字元）');
    process.exit(1);
  }
  if (!model) {
    console.error('請設定 LOCAL_AI_MODEL（模型名稱，例如 qwen3:30b）');
    process.exit(1);
  }
  createDesktopServer({ token, upstream, model }).listen(port, '127.0.0.1', () => {
    console.log(`查證桌機程式已啟動：http://127.0.0.1:${port}，模型 ${model}，上游 ${upstream}`);
  });
}
