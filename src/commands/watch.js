import { getOption, getSubcommand, getUserId } from '../discord.js';
import { fetchTwQuotes } from '../data/twse.js';
import { fetchUsQuote } from '../data/finnhub.js';
import { listEmbed, COLOR_FLAT } from '../format.js';
import { resolveTw } from './tw.js';
import { MAX_WATCH, classifySymbol, getWatchlist, addToWatchlist, removeFromWatchlist } from '../watchlist.js';

const label = (item) => (item.name ? `${item.name} (${item.code})` : item.code);
const message = (description) => ({ embeds: [{ description, color: COLOR_FLAT }] });

async function add(interaction, env, now) {
  const input = String(getOption(interaction, 'symbol') ?? '').trim();
  let item;
  if (classifySymbol(input) === 'tw') {
    const r = await resolveTw(env, input, now);
    if (r.error) return r;
    item = { market: 'tw', code: r.match.code, twMarket: r.match.market, name: r.match.name };
  } else {
    const code = input.toUpperCase();
    if (!(await fetchUsQuote(code, env.FINNHUB_API_KEY))) return { error: `找不到「${code}」` };
    item = { market: 'us', code };
  }
  const result = await addToWatchlist(env, getUserId(interaction), item);
  if (result === 'duplicate') return { error: `${label(item)} 已經在自選股裡了` };
  if (result === 'full') return { error: `自選股最多 ${MAX_WATCH} 檔，請先用 /watch remove 移除` };
  return message(`已加入 ${label(item)}`);
}

// 直接在自己的自選股裡比對代號或名稱，不需要查台股清單
async function remove(interaction, env) {
  const input = String(getOption(interaction, 'symbol') ?? '').trim();
  const userId = getUserId(interaction);
  const upper = input.toUpperCase();
  const target = (await getWatchlist(env, userId)).find((i) => i.code.toUpperCase() === upper || i.name === input);
  if (!target || (await removeFromWatchlist(env, userId, target)) === 'missing') {
    return { error: `自選股裡沒有「${input}」` };
  }
  return message(`已移除 ${label(target)}`);
}

async function list(interaction, env, now) {
  const items = await getWatchlist(env, getUserId(interaction));
  if (!items.length) return message('自選股是空的，用 /watch add 加入');

  const twItems = items.filter((i) => i.market === 'tw');
  const usItems = items.filter((i) => i.market === 'us');
  const [twRes, ...usRes] = await Promise.allSettled([
    twItems.length ? fetchTwQuotes(twItems.map((i) => ({ code: i.code, market: i.twMarket }))) : [],
    ...usItems.map((i) => fetchUsQuote(i.code, env.FINNHUB_API_KEY)),
  ]);

  const quotes = new Map();
  if (twRes.status === 'fulfilled') for (const q of twRes.value) quotes.set(`tw:${q.symbol}`, q);
  usRes.forEach((r, idx) => {
    if (r.status === 'fulfilled' && r.value) quotes.set(`us:${usItems[idx].code}`, r.value);
  });

  const rows = items.map((i) =>
    quotes.get(`${i.market}:${i.code}`) ?? { symbol: i.code, name: i.name ?? i.code, missing: true });
  const embed = listEmbed('我的自選股', rows, now);

  // 資料來源失敗時說明原因，免得使用者以為是程式壞了
  const notes = [];
  if (twRes.status === 'rejected') notes.push('台股資料暫時無法取得');
  const usErrors = usRes.filter((r) => r.status === 'rejected').map((r) => r.reason?.message);
  if (usErrors.includes('FINNHUB_RATE_LIMIT')) notes.push('美股查詢太頻繁，請一分鐘後再試');
  else if (usErrors.length) notes.push('美股資料暫時無法取得');
  if (notes.length) embed.description += `\n${notes.join('\n')}`;
  return { embeds: [embed] };
}

export async function watch(interaction, env, now = new Date()) {
  const subcommand = getSubcommand(interaction);
  if (subcommand === 'add') return add(interaction, env, now);
  if (subcommand === 'remove') return remove(interaction, env);
  if (subcommand === 'list') return list(interaction, env, now);
  return { error: '未知的子指令' };
}
