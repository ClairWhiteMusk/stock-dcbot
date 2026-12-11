// /ask 的回答卡片。Worker 和桌機程式共用，不能用到 Workers 專屬 API 或 src/data/。
import { defang, truncate, footerText, sourcesField } from '../ai/cardparts.js';

const BLURPLE = 0x5865F2;
const MAX_QUESTION = 100;

export function buildAskCardContext(question, facts) {
  const flat = question.trim().replace(/\s*\n+\s*/g, ' ');
  return { question: truncate(flat, MAX_QUESTION), facts };
}

export function buildAskCard(result, ctx, source, search = { status: 'none', sources: [] }) {
  const fields = [];
  if (ctx.facts.length) fields.push({ name: '參考數據', value: ctx.facts.join('\n') });
  const sources = sourcesField(search.sources ?? []);
  if (sources) fields.push(sources);
  return {
    title: `💬 ${defang(ctx.question)}`,
    description: defang(result.answer),
    color: BLURPLE,
    fields,
    footer: { text: footerText('ask', source, search.status) },
  };
}
