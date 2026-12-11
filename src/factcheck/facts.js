// 查出訊息提到的股票的真實報價，整理成給 AI 的「參考數據」
import { fetchTwQuotes } from '../data/twse.js';
import { fetchUsQuote } from '../data/finnhub.js';
import { formatNumber } from '../format.js';
import { isTwMarketOpen, isUsMarketOpen } from '../markethours.js';

const sign = (n) => (n < 0 ? '-' : '+');

function status(q, now) {
  if (q.noTrade) return '今日尚無成交';
  if (q.estimated) return '盤中估計價';
  const open = q.market === 'tw' ? isTwMarketOpen(now) : isUsMarketOpen(now);
  return open ? '盤中' : '已收盤';
}

function describe(q, now) {
  const label = q.name && q.name !== q.symbol ? `${q.name}(${q.symbol})` : q.symbol;
  const change = `${sign(q.change)}${formatNumber(Math.abs(q.change))}`;
  const pct = `${sign(q.changePercent)}${Math.abs(q.changePercent).toFixed(2)}%`;
  return `${label} 現價 ${formatNumber(q.price)}，今日 ${change}（${pct}），${status(q, now)}`;
}

export async function buildFacts(env, stocks, now) {
  const tw = stocks.filter((s) => s.market === 'tw');
  const us = stocks.filter((s) => s.market === 'us');
  const jobs = [];
  if (tw.length) jobs.push(fetchTwQuotes(tw.map((s) => ({ code: s.code, market: s.twMarket }))));
  for (const s of us) jobs.push(fetchUsQuote(s.code, env.FINNHUB_API_KEY).then((q) => [q]));

  const settled = await Promise.allSettled(jobs);
  const quotes = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).filter(Boolean);
  const order = new Map(stocks.map((s, i) => [s.code, i]));
  quotes.sort((a, b) => (order.get(a.symbol) ?? 0) - (order.get(b.symbol) ?? 0));
  return quotes.map((q) => describe(q, now));
}
