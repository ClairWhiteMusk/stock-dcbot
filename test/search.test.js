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
  expect(await searchSearxng('http://s', 'q', { fetchImpl })).toEqual([{ title: '', url: 'https://a/', content: '' }]) // 網址會正規化;
});

test('HTTP 403（沒開 JSON 格式）丟錯', async () => {
  await expect(searchSearxng('http://s', 'q', { fetchImpl: async () => new Response('', { status: 403 }) })).rejects.toThrow();
});

test('回傳不是 JSON 丟錯', async () => {
  await expect(searchSearxng('http://s', 'q', { fetchImpl: async () => new Response('<html>') })).rejects.toThrow();
});

test('網址只留 http/https，含中括號、小括號或空白的丟掉', async () => {
  const results = [
    { title: 'ok', url: 'https://a.tw/x?y=1' },
    { title: 'js', url: 'javascript:alert(1)' },
    { title: 'md', url: 'https://a.com/[點我](https://evil)' },
    { title: 'bad', url: 'not a url' },
    { title: 'sp', url: 'https://a.tw/a b' },
  ];
  const r = await searchSearxng('http://s', 'q', { fetchImpl: async () => new Response(JSON.stringify({ results })) });
  expect(r.map((x) => x.title)).toEqual(['ok', 'sp']);
  expect(r[1].url).toBe('https://a.tw/a%20b');
});
