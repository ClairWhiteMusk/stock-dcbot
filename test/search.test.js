import { test, expect, vi } from 'vitest';
import { searchSearxng } from '../desktop/search.js';

test('取前 5 筆、只留三個欄位、摘要截 300 字', async () => {
  const results = Array.from({ length: 7 }, (_, i) => ({ title: `t${i}`, url: `https://x/${i}`, content: '字'.repeat(400), engine: 'g' }));
  const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ results })));
  const r = await searchSearxng('http://127.0.0.1:8888/', '台積電 營收', { fetchImpl });
  expect(fetchImpl.mock.calls[0][0]).toBe('http://127.0.0.1:8888/search?q=%E5%8F%B0%E7%A9%8D%E9%9B%BB+%E7%87%9F%E6%94%B6&format=json');
  expect(fetchImpl.mock.calls[0][1].signal).toBeDefined();
  expect(r).toHaveLength(5);
  expect(r[0]).toEqual({ title: 't0', url: 'https://x/0', content: '字'.repeat(300) + '…' });
});

test('缺欄位時用空字串，沒有網址的結果丟掉', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ results: [{ url: 'https://a' }, { title: 'no url' }] }));
  expect(await searchSearxng('http://s', 'q', { fetchImpl })).toEqual([{ title: '', url: 'https://a', content: '' }]);
});

test('HTTP 403（沒開 JSON 格式）丟錯', async () => {
  await expect(searchSearxng('http://s', 'q', { fetchImpl: async () => new Response('', { status: 403 }) })).rejects.toThrow();
});

test('回傳不是 JSON 丟錯', async () => {
  await expect(searchSearxng('http://s', 'q', { fetchImpl: async () => new Response('<html>') })).rejects.toThrow();
});
