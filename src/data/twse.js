import { round2 } from '../util.js';

const BASE = 'https://mis.twse.com.tw/stock/api/getStockInfo.jsp';
const INDEX_CODES = new Set(['t00', 'o00']);

const unavailable = () => new Error('TWSE_UNAVAILABLE');

const num = (v) => {
  const n = Number(String(v ?? '').split('_')[0]);
  return v && v !== '-' && Number.isFinite(n) && n > 0 ? n : NaN;
};

function toQuote(row) {
  const prev = Number(row.y);
  const last = num(row.z);
  const tradedToday = Number.isFinite(num(row.o));
  // 沒有成交價：今天還沒開出 → 用昨收；已經開出（例如收盤前集合競價）→ 用最佳買價或賣價估計
  const bidAsk = Number.isFinite(num(row.b)) ? num(row.b) : num(row.a);
  let price = last;
  let noTrade = false;
  let estimated = false;
  if (!Number.isFinite(last)) {
    if (tradedToday && Number.isFinite(bidAsk)) {
      price = bidAsk;
      estimated = true;
    } else {
      price = prev;
      noTrade = true;
    }
  }
  const change = round2(price - prev);
  return {
    symbol: row.c,
    name: row.n,
    price,
    change,
    changePercent: prev ? round2((change / prev) * 100) : 0,
    volume: INDEX_CODES.has(row.c) || row.v == null ? null : Number(row.v),
    time: row.tlong ? new Date(Number(row.tlong)) : null,
    noTrade,
    estimated,
    market: 'tw',
  };
}

export async function fetchTwQuotes(items) {
  if (!items.length) return [];
  const exCh = items.map((i) => `${i.market}_${i.code}.tw`).join('|');
  let data;
  try {
    const res = await fetch(`${BASE}?ex_ch=${exCh}&json=1&delay=0`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw unavailable();
    data = await res.json();
  } catch {
    throw unavailable();
  }
  if (!Array.isArray(data?.msgArray)) throw unavailable();

  const byCode = new Map(data.msgArray.map((row) => [row.c, row]));
  return items.filter((i) => byCode.has(i.code)).map((i) => toQuote(byCode.get(i.code)));
}
