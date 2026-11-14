import { round2 } from '../util.js';

export async function fetchUsQuote(symbol, apiKey) {
  const sym = String(symbol).trim().toUpperCase();
  const url = `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(sym)}&token=${apiKey}`;
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  } catch {
    throw new Error('FINNHUB_UNAVAILABLE');
  }
  if (res.status === 429) throw new Error('FINNHUB_RATE_LIMIT');
  if (!res.ok) throw new Error('FINNHUB_UNAVAILABLE');
  const d = await res.json().catch(() => null);
  if (!d) throw new Error('FINNHUB_UNAVAILABLE');
  if (!d.c && !d.pc) return null;
  return {
    symbol: sym,
    name: sym,
    price: d.c,
    change: round2(d.d ?? 0),
    changePercent: round2(d.dp ?? 0),
    volume: null,
    time: d.t ? new Date(d.t * 1000) : null,
    noTrade: false,
    market: 'us',
  };
}
