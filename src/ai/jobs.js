// 依工作種類（查證／問答）解析模型回答並做卡片。Worker 的佇列和桌機程式共用。
import { parseVerdict } from './prompt.js';
import { parseAnswer } from './askprompt.js';
import { buildCard } from '../factcheck/card.js';
import { buildAskCard } from '../ask/card.js';

const MAX_SOURCES = 3;
const KINDS = ['factcheck', 'ask'];

// 舊版工作沒有 kind，當作查證
export function jobKind(job) {
  const kind = job?.kind ?? 'factcheck';
  return KINDS.includes(kind) ? kind : null;
}

// 只留真的出現在這次搜尋結果裡的網址，防止模型編造連結
export function pickSources(modelSources, results) {
  const byUrl = new Map(results.map((r) => [r.url, r]));
  const picked = [];
  for (const url of new Set(modelSources)) {
    const hit = byUrl.get(url);
    if (hit) picked.push({ title: hit.title, url: hit.url });
    if (picked.length === MAX_SOURCES) break;
  }
  return picked;
}

export function renderJob(job, raw, source, search = { status: 'none', results: [] }) {
  const kind = jobKind(job);
  const parsed = kind === 'ask' ? parseAnswer(raw) : kind === 'factcheck' ? parseVerdict(raw) : null;
  if (!parsed) return null;
  const cardSearch = { status: search.status, sources: pickSources(parsed.sources, search.results ?? []) };
  return kind === 'ask'
    ? buildAskCard(parsed, job.card, source, cardSearch)
    : buildCard(parsed, job.card, source, cardSearch);
}

export function failedMessage(kind, source) {
  if (source === 'cloud') return 'AI 暫時無法使用，請稍後再試';
  return kind === 'ask' ? '桌機模型回答失敗，請再試一次' : '桌機模型判斷失敗，請再試一次';
}
