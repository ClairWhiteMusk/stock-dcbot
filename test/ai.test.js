import { describe, test, expect, vi, afterEach } from 'vitest';
import { askCloud } from '../src/ai/cloud.js';
import { dispatchToDesktop } from '../src/ai/dispatch.js';
import { mockFetch } from './helpers.js';

const MESSAGES = [{ role: 'user', content: 'hi' }];
const cloudEnv = (run) => ({ CLOUD_AI_MODEL: '@cf/qwen/qwen3-30b-a3b-fp8', AI: { run: vi.fn(run) } });

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('askCloud', () => {
  test('傳入模型名稱和 messages，回傳 response', async () => {
    const env = cloudEnv(async () => ({ response: '{"a":1}' }));
    await expect(askCloud(env, MESSAGES)).resolves.toBe('{"a":1}');
    const [model, input] = env.AI.run.mock.calls[0];
    expect(model).toBe('@cf/qwen/qwen3-30b-a3b-fp8');
    expect(input.messages).toHaveLength(1);
    expect(input.max_tokens).toBe(1500);
  });

  test('在最後一則 user 訊息加上 /no_think 關掉思考模式，不改到傳入的 messages', async () => {
    const env = cloudEnv(async () => ({ response: 'ok' }));
    const messages = [{ role: 'system', content: 's' }, { role: 'user', content: 'hi' }];
    await askCloud(env, messages);
    const sent = env.AI.run.mock.calls[0][1].messages;
    expect(sent[0]).toEqual({ role: 'system', content: 's' });
    expect(sent[1]).toEqual({ role: 'user', content: 'hi\n\n/no_think' });
    expect(messages[1].content).toBe('hi');
  });

  test('response 已經是物件時轉回 JSON 字串', async () => {
    const env = cloudEnv(async () => ({ response: { fact: { verdict: 'none' } } }));
    await expect(askCloud(env, MESSAGES)).resolves.toBe('{"fact":{"verdict":"none"}}');
  });

  test('回傳 OpenAI 格式時也能取到內容', async () => {
    const env = cloudEnv(async () => ({ choices: [{ message: { content: 'ok' } }] }));
    await expect(askCloud(env, MESSAGES)).resolves.toBe('ok');
  });

  test('出錯（例如額度用完）時丟 CLOUD_AI_UNAVAILABLE', async () => {
    const env = cloudEnv(async () => { throw new Error('4006: daily free allocation exceeded'); });
    await expect(askCloud(env, MESSAGES)).rejects.toThrow('CLOUD_AI_UNAVAILABLE');
  });

  test('回傳空內容時丟 CLOUD_AI_UNAVAILABLE', async () => {
    const env = cloudEnv(async () => ({ response: '' }));
    await expect(askCloud(env, MESSAGES)).rejects.toThrow('CLOUD_AI_UNAVAILABLE');
  });

  test('超過指定時間時丟 CLOUD_AI_UNAVAILABLE', async () => {
    vi.useFakeTimers();
    const env = cloudEnv(() => new Promise(() => {}));
    const p = askCloud(env, MESSAGES, 5000);
    const check = expect(p).rejects.toThrow('CLOUD_AI_UNAVAILABLE');
    await vi.advanceTimersByTimeAsync(5000);
    await check;
  });
});

describe('dispatchToDesktop', () => {
  const env = { LOCAL_AI_URL: 'https://desk.ts.net/', LOCAL_AI_TOKEN: 'secret-token' };
  const job = { applicationId: 'app1', interactionToken: 'tok', messages: MESSAGES, card: {} };

  test('網址、header、body 都正確，202 回 true', async () => {
    const f = mockFetch([[/desk\.ts\.net/, () => new Response('{"accepted":true}', { status: 202 })]]);
    await expect(dispatchToDesktop(env, job)).resolves.toBe(true);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://desk.ts.net/jobs');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer secret-token');
    expect(init.headers['content-type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual(job);
    expect(init.signal).toBeDefined();
  });

  test('沒設定網址時回 false 且不發請求', async () => {
    const f = mockFetch([]);
    await expect(dispatchToDesktop({}, job)).resolves.toBe(false);
    expect(f).not.toHaveBeenCalled();
  });

  test('遇到 502 回 false', async () => {
    mockFetch([[/desk/, () => new Response('bad gateway', { status: 502 })]]);
    await expect(dispatchToDesktop(env, job)).resolves.toBe(false);
  });

  test('遇到 503（桌機忙）回 false', async () => {
    mockFetch([[/desk/, () => new Response('busy', { status: 503 })]]);
    await expect(dispatchToDesktop(env, job)).resolves.toBe(false);
  });

  test('連線錯誤回 false', async () => {
    mockFetch([[/desk/, () => { throw new TypeError('fetch failed'); }]]);
    await expect(dispatchToDesktop(env, job)).resolves.toBe(false);
  });

  test('回 200 也不算交出去', async () => {
    mockFetch([[/desk/, () => new Response('ok', { status: 200 })]]);
    await expect(dispatchToDesktop(env, job)).resolves.toBe(false);
  });
});
