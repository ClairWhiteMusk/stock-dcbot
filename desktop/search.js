// 用桌機上的 SearXNG 搜尋網路。SearXNG 要在 settings.yml 的 search.formats 開啟 json。
import { truncate } from '../src/ai/cardparts.js';

const MAX_RESULTS = 5;
const MAX_CONTENT = 300;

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
    .filter((r) => str(r?.url))
    .slice(0, MAX_RESULTS)
    .map((r) => ({ title: str(r.title), url: r.url, content: truncate(str(r.content), MAX_CONTENT) }));
}
