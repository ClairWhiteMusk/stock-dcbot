import { getOption } from '../discord.js';
import { getStockList, resolveTwSymbol } from '../data/stocklist.js';
import { fetchTwQuotes } from '../data/twse.js';
import { quoteEmbed } from '../format.js';

export const notFound = (query) => ({ error: `找不到「${String(query).trim()}」` });

// 回傳 {match} 或 {error}，/tw 和 /watch 共用
export async function resolveTw(env, query, now) {
  const r = resolveTwSymbol(query, await getStockList(env, now));
  if (r.match) return { match: r.match };
  if (r.candidates) {
    return { error: `找到多檔，請用代號查：\n${r.candidates.map((c) => `${c.code} ${c.name}`).join('\n')}` };
  }
  return notFound(query);
}

export async function tw(interaction, env, now = new Date()) {
  const query = getOption(interaction, 'symbol');
  const r = await resolveTw(env, query, now);
  if (r.error) return r;
  const [quote] = await fetchTwQuotes([{ code: r.match.code, market: r.match.market }]);
  if (!quote) return notFound(query);
  return { embeds: [quoteEmbed(quote, now)] };
}
