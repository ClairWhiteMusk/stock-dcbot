import { test, expect, vi } from 'vitest';
import { runWithSearch, withSearchInstructions, SEARCH_TOOL } from '../desktop/toolloop.js';

const RESULTS = [{ title: 'A', url: 'https://a.tw', content: '營收 2,600 億' }];
const MESSAGES = [{ role: 'system', content: 'SYS' }, { role: 'user', content: 'USER' }];
const call = (id, args, name = 'web_search') => ({ id, type: 'function', function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) } });
const later = () => Date.now() + 60000;
const run = (chat, search, extra = {}) => runWithSearch({ chat, search, messages: MESSAGES, kind: 'ask', query: '原始問題', deadline: later(), ...extra });

test('模型搜一次再回答：status ok、tool 訊息帶結果', async () => {
  const chat = vi.fn()
    .mockResolvedValueOnce({ content: null, tool_calls: [call('c1', { query: '台積電 11月營收' })] })
    .mockResolvedValueOnce({ content: '{"answer":"好"}' });
  const search = vi.fn(async () => RESULTS);
  const r = await run(chat, search);
  expect(search).toHaveBeenCalledWith('台積電 11月營收');
  expect(r).toEqual({ raw: '{"answer":"好"}', search: { status: 'ok', results: RESULTS } });
  const first = chat.mock.calls[0][0];
  expect(first.tools[0].function.name).toBe('web_search');
  expect(first.messages[0].content).toContain('web_search');
  expect(first.timeoutMs).toBeGreaterThan(0);
  const second = chat.mock.calls[1][0].messages;
  expect(second.at(-2)).toMatchObject({ role: 'assistant', tool_calls: [call('c1', { query: '台積電 11月營收' })] });
  expect(second.at(-1)).toEqual({ role: 'tool', tool_call_id: 'c1', content: JSON.stringify(RESULTS) });
});

test('不改動傳進來的 messages', async () => {
  const chat = vi.fn().mockResolvedValue({ content: '{"answer":"a"}' });
  await run(chat, vi.fn());
  expect(MESSAGES[0].content).toBe('SYS');
});

test('三輪後強制回答：第 4 次 chat 不附 tools', async () => {
  const chat = vi.fn()
    .mockResolvedValueOnce({ tool_calls: [call('c1', { query: 'a' })] })
    .mockResolvedValueOnce({ tool_calls: [call('c2', { query: 'b' })] })
    .mockResolvedValueOnce({ tool_calls: [call('c3', { query: 'c' })] })
    .mockResolvedValueOnce({ content: '{"answer":"完"}' });
  const r = await run(chat, vi.fn(async () => RESULTS));
  expect(chat).toHaveBeenCalledTimes(4);
  expect(chat.mock.calls[3][0].tools).toBeUndefined();
  expect(r.raw).toBe('{"answer":"完"}');
});

test('一輪裡 5 個搜尋只執行前 3 個', async () => {
  const chat = vi.fn()
    .mockResolvedValueOnce({ tool_calls: ['1', '2', '3', '4', '5'].map((n) => call(`c${n}`, { query: n })) })
    .mockResolvedValueOnce({ content: '{"answer":"a"}' });
  const search = vi.fn(async () => RESULTS);
  await run(chat, search);
  expect(search.mock.calls.map((c) => c[0])).toEqual(['1', '2', '3']);
});

test('搜尋全部失敗：status failed，tool 訊息是搜尋失敗', async () => {
  const chat = vi.fn()
    .mockResolvedValueOnce({ tool_calls: [call('c1', { query: 'a' })] })
    .mockResolvedValueOnce({ content: '{"answer":"a"}' });
  const r = await run(chat, vi.fn(async () => { throw new Error('down'); }));
  expect(r.search).toEqual({ status: 'failed', results: [] });
  expect(chat.mock.calls[1][0].messages.at(-1)).toEqual({ role: 'tool', tool_call_id: 'c1', content: '{"error":"搜尋失敗"}' });
});

test('一次成功一次失敗：status ok', async () => {
  const chat = vi.fn()
    .mockResolvedValueOnce({ tool_calls: [call('c1', { query: 'a' }), call('c2', { query: 'b' })] })
    .mockResolvedValueOnce({ content: '{"answer":"a"}' });
  const search = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(RESULTS);
  expect((await run(chat, search)).search.status).toBe('ok');
});

test('模型不搜尋：status none', async () => {
  const chat = vi.fn().mockResolvedValue({ content: '{"answer":"a"}' });
  const search = vi.fn();
  expect(await run(chat, search)).toEqual({ raw: '{"answer":"a"}', search: { status: 'none', results: [] } });
  expect(search).not.toHaveBeenCalled();
});

test('content 是文字形式 <tool_call>：退路 B，搜 query、不附 tools 再問', async () => {
  const chat = vi.fn()
    .mockResolvedValueOnce({ content: '<tool_call>{"name":"web_search"}</tool_call>' })
    .mockResolvedValueOnce({ content: '{"answer":"B"}' });
  const search = vi.fn(async () => RESULTS);
  const r = await run(chat, search);
  expect(search).toHaveBeenCalledWith('原始問題');
  const fallback = chat.mock.calls[1][0];
  expect(fallback.tools).toBeUndefined();
  expect(fallback.messages.at(-1).content).toContain(`<search_results>${JSON.stringify(RESULTS)}</search_results>`);
  expect(fallback.messages.at(-1).content.startsWith('USER')).toBe(true);
  expect(r).toEqual({ raw: '{"answer":"B"}', search: { status: 'ok', results: RESULTS } });
});

test('退路 B 搜尋失敗：註明沒有回應、status failed', async () => {
  const chat = vi.fn()
    .mockResolvedValueOnce({ content: '<tool_call>x</tool_call>' })
    .mockResolvedValueOnce({ content: '{"answer":"B"}' });
  const r = await run(chat, vi.fn(async () => { throw new Error('down'); }));
  expect(chat.mock.calls[1][0].messages.at(-1).content).toContain('（搜尋服務沒有回應）');
  expect(r.search.status).toBe('failed');
});

test('第一次 chat 回 400：退路 B', async () => {
  const chat = vi.fn()
    .mockRejectedValueOnce(Object.assign(new Error('模型回應 400'), { status: 400 }))
    .mockResolvedValueOnce({ content: '{"answer":"B"}' });
  const r = await run(chat, vi.fn(async () => RESULTS));
  expect(chat.mock.calls[1][0].tools).toBeUndefined();
  expect(r.raw).toBe('{"answer":"B"}');
});

test('第一次 chat 回 500：往外丟', async () => {
  const chat = vi.fn().mockRejectedValueOnce(Object.assign(new Error('模型回應 500'), { status: 500 }));
  await expect(run(chat, vi.fn())).rejects.toThrow('500');
});

test('工具名稱不認得：退路 B', async () => {
  const chat = vi.fn()
    .mockResolvedValueOnce({ tool_calls: [call('c1', { query: 'a' }, 'open_url')] })
    .mockResolvedValueOnce({ content: '{"answer":"B"}' });
  const search = vi.fn(async () => RESULTS);
  await run(chat, search);
  expect(search).toHaveBeenCalledWith('原始問題');
  expect(chat.mock.calls[1][0].tools).toBeUndefined();
});

test('參數不是合法 JSON：退路 B', async () => {
  const chat = vi.fn()
    .mockResolvedValueOnce({ tool_calls: [call('c1', '{bad')] })
    .mockResolvedValueOnce({ content: '{"answer":"B"}' });
  const search = vi.fn(async () => RESULTS);
  await run(chat, search);
  expect(search).toHaveBeenCalledWith('原始問題');
});

test('超過 deadline：丟 TimeoutError', async () => {
  const chat = vi.fn();
  const err = await run(chat, vi.fn(), { deadline: Date.now() - 1 }).catch((e) => e);
  expect(err.name).toBe('TimeoutError');
  expect(chat).not.toHaveBeenCalled();
});

test('factcheck 的搜尋說明多一句 correct／wrong 判準，ask 沒有', () => {
  const fc = withSearchInstructions(MESSAGES, 'factcheck')[0].content;
  const ak = withSearchInstructions(MESSAGES, 'ask')[0].content;
  expect(fc.startsWith('SYS')).toBe(true);
  expect(fc).toContain('correct');
  expect(ak).not.toContain('correct');
  expect(ak).toContain('"sources"');
  expect(SEARCH_TOOL.function.parameters.required).toEqual(['query']);
});

test('tool_call 沒有 id 時補上，tool 訊息對得起來', async () => {
  const noId = { type: 'function', function: { name: 'web_search', arguments: '{"query":"a"}' } };
  const chat = vi.fn()
    .mockResolvedValueOnce({ tool_calls: [noId, { ...noId }] })
    .mockResolvedValueOnce({ content: '{"answer":"a"}' });
  await run(chat, vi.fn(async () => RESULTS));
  const msgs = chat.mock.calls[1][0].messages;
  const ids = msgs.at(-3).tool_calls.map((c) => c.id);
  expect(ids.every(Boolean)).toBe(true);
  expect(new Set(ids).size).toBe(2);
  expect([msgs.at(-2).tool_call_id, msgs.at(-1).tool_call_id]).toEqual(ids);
});

test('最後一輪還是回 tool_calls 且沒有內容：退路 B', async () => {
  const chat = vi.fn()
    .mockResolvedValueOnce({ tool_calls: [call('c1', { query: 'a' })] })
    .mockResolvedValueOnce({ tool_calls: [call('c2', { query: 'b' })] })
    .mockResolvedValueOnce({ tool_calls: [call('c3', { query: 'c' })] })
    .mockResolvedValueOnce({ content: '', tool_calls: [call('c4', { query: 'd' })] })
    .mockResolvedValueOnce({ content: '{"answer":"B"}' });
  const search = vi.fn(async () => RESULTS);
  const r = await run(chat, search);
  expect(search).toHaveBeenLastCalledWith('原始問題');
  expect(r.raw).toBe('{"answer":"B"}');
});
