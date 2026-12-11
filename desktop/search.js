// 用桌機上的 SearXNG 搜尋網路。SearXNG 要在 settings.yml 的 search.formats 開啟 json。
import { truncate } from '../src/ai/cardparts.js';

const MAX_RESULTS = 5;
const MAX_CONTENT = 300;

// 只留 http/https 網址；含中括號、小括號、角括號的網址可能在 Discord 變成偽裝連結，直接丟掉
function safeUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  return /[[\]()<>\s]/.test(url.href) ? null : url.href;
}

export async function searchSearxng(baseUrl, query, { timeoutMs = 10000, fetchImpl = fetch } = {}) {
  const params = new URLSearchParams({ q: query, format: 'json' });
  const res = await fetchImpl(`${baseUrl.replace(/\/+$/, '')}/search?${params}`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`SearXNG 回應 ${res.status}`);
  const data = await res.json();
  const str = (v) => (typeof v === 'string' ? v : '');
  return (Array.isArray(data?.results) ? data.results : [])
    .map((r) => ({ r, url: safeUrl(str(r?.url)) }))
    .filter((x) => x.url)
    .slice(0, MAX_RESULTS)
    .map(({ r, url }) => ({ title: str(r.title), url, content: truncate(str(r.content), MAX_CONTENT) }));
}
