const KEY = 'stocklist';
const MAX_AGE_MS = 24 * 3600 * 1000;
const TWSE_URL = 'https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL';
const TPEX_URL = 'https://www.tpex.org.tw/openapi/v1/tpex_mainboard_quotes';

async function fetchRows(url, timeoutMs) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const rows = await res.json();
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('empty');
  return rows;
}

const toTse = (r) => ({ code: r.Code, name: r.Name, market: 'tse' });
const toOtc = (r) => ({ code: r.SecuritiesCompanyCode, name: r.CompanyName, market: 'otc' });

// 櫃買中心常常不回應 Cloudflare 的連線，所以上櫃清單抓不到時可以給 otcFallback（沿用舊的上櫃股票）。
// 沒給 otcFallback 時兩邊都必須成功（給 Mac 上的 seed-stocklist 腳本用）。
export async function downloadList({ otcFallback } = {}) {
  const [tse, otc] = await Promise.allSettled([fetchRows(TWSE_URL, 8000), fetchRows(TPEX_URL, 5000)]);
  if (tse.status === 'rejected') throw tse.reason;
  let otcItems;
  if (otc.status === 'fulfilled') otcItems = otc.value.map(toOtc);
  else if (otcFallback) otcItems = otcFallback;
  else throw otc.reason;
  return [...tse.value.map(toTse), ...otcItems];
}

export async function getStockList(env, now = new Date()) {
  const cached = await env.STOCK_KV.get(KEY, 'json');
  if (cached && now.getTime() - cached.updatedAt < MAX_AGE_MS) return cached.items;
  try {
    const otcFallback = (cached?.items ?? []).filter((i) => i.market === 'otc');
    const items = await downloadList({ otcFallback });
    await env.STOCK_KV.put(KEY, JSON.stringify({ updatedAt: now.getTime(), items }));
    return items;
  } catch (err) {
    if (cached?.items?.length) return cached.items;
    throw new Error('STOCKLIST_UNAVAILABLE');
  }
}

export function resolveTwSymbol(query, list) {
  const q = String(query ?? '').trim();
  if (!q) return { notFound: true };
  const upper = q.toUpperCase();

  const byCode = list.find((s) => s.code.toUpperCase() === upper);
  if (byCode) return { match: byCode };
  const byName = list.find((s) => s.name === q);
  if (byName) return { match: byName };

  const partial = list.filter((s) => s.name.includes(q));
  if (partial.length === 1) return { match: partial[0] };
  if (partial.length > 1) {
    const candidates = [...partial]
      .sort((a, b) => a.name.length - b.name.length || a.code.localeCompare(b.code))
      .slice(0, 5)
      .map(({ code, name }) => ({ code, name }));
    return { candidates };
  }
  return { notFound: true };
}
