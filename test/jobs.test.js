import { test, expect } from 'vitest';
import { pickSources, jobKind, renderJob, failedMessage } from '../src/ai/jobs.js';

const RESULTS = [{ title: 'A', url: 'https://a.tw', content: '' }, { title: 'B', url: 'https://b.tw', content: '' }];
const CTX = { excerpt: '台積電營收創新高', link: 'https://discord.com/channels/g1/c1/m1', facts: [] };

test('pickSources 丟掉編造的網址、去重、保留模型順序', () => {
  expect(pickSources(['https://fake.tw', 'https://b.tw', 'https://b.tw', 'https://a.tw'], RESULTS))
    .toEqual([{ title: 'B', url: 'https://b.tw' }, { title: 'A', url: 'https://a.tw' }]);
});

test('pickSources 最多 3 個', () => {
  const results = ['1', '2', '3', '4'].map((n) => ({ title: n, url: `https://x/${n}`, content: '' }));
  expect(pickSources(results.map((r) => r.url), results)).toHaveLength(3);
});

test('jobKind 預設查證、不認得回 null', () => {
  expect(jobKind({})).toBe('factcheck');
  expect(jobKind({ kind: 'factcheck' })).toBe('factcheck');
  expect(jobKind({ kind: 'ask' })).toBe('ask');
  expect(jobKind({ kind: 'x' })).toBeNull();
});

test('renderJob 查證卡片只放真實來源', () => {
  const raw = JSON.stringify({ fact: { verdict: 'correct', note: 'a' }, logic: { verdict: 'none', note: '' }, sources: ['https://fake.tw', 'https://a.tw'] });
  const card = renderJob({ kind: 'factcheck', card: CTX }, raw, 'local', { status: 'ok', results: RESULTS });
  expect(card.title).toBe('🔍 查證結果');
  expect(card.fields.find((f) => f.name === '參考來源').value).toBe('A — https://a.tw');
  expect(card.footer.text).toBe('由桌機模型判斷・已搜尋網路・AI 判斷僅供參考');
});

test('renderJob 沒有搜尋時來源全部丟掉', () => {
  const raw = JSON.stringify({ answer: '好', sources: ['https://a.tw'] });
  const card = renderJob({ kind: 'ask', card: { question: 'q', facts: [] } }, raw, 'cloud');
  expect(card.description).toBe('好');
  expect(card.fields).toEqual([]);
});

test('renderJob 解析失敗或種類不認得回 null', () => {
  expect(renderJob({ kind: 'ask', card: { question: 'q', facts: [] } }, '亂講', 'cloud')).toBeNull();
  expect(renderJob({ kind: 'x', card: {} }, '{"answer":"a"}', 'cloud')).toBeNull();
});

test('failedMessage', () => {
  expect(failedMessage('ask', 'local')).toBe('桌機模型回答失敗，請再試一次');
  expect(failedMessage('factcheck', 'local')).toBe('桌機模型判斷失敗，請再試一次');
  expect(failedMessage('ask', 'cloud')).toBe('AI 暫時無法使用，請稍後再試');
  expect(failedMessage('factcheck', 'cloud')).toBe('AI 暫時無法使用，請稍後再試');
});
