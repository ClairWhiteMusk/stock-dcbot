import { fetchTwQuotes } from '../data/twse.js';
import { fetchUsQuote } from '../data/finnhub.js';
import { listEmbed } from '../format.js';

const TW_INDEXES = [{ code: 't00', market: 'tse' }, { code: 'o00', market: 'otc' }];
const US_ETFS = ['DIA', 'QQQ', 'SPY'];

export async function market(interaction, env, now = new Date()) {
  const [twRes, ...usRes] = await Promise.allSettled([
    fetchTwQuotes(TW_INDEXES),
    ...US_ETFS.map((s) => fetchUsQuote(s, env.FINNHUB_API_KEY)),
  ]);
  const twQuotes = twRes.status === 'fulfilled' ? twRes.value : [];
  const usQuotes = usRes.filter((r) => r.status === 'fulfilled' && r.value).map((r) => r.value);
  const twFailed = twQuotes.length === 0;
  const usFailed = usQuotes.length < US_ETFS.length;

  if (twFailed && usQuotes.length === 0) return { error: '大盤資料暫時無法取得，請稍後再試' };

  const embed = listEmbed('大盤總覽', [...twQuotes, ...usQuotes], now);
  const notes = [];
  if (twFailed) notes.push('台股資料暫時無法取得');
  if (usFailed) notes.push('美股資料暫時無法取得');
  if (notes.length) embed.description += `\n${notes.join('\n')}`;
  const etfNote = '美股以 ETF 代表：DIA＝道瓊、QQQ＝那斯達克、SPY＝S&P 500';
  embed.footer = { text: embed.footer ? `${embed.footer.text}\n${etfNote}` : etfNote };
  return { embeds: [embed] };
}
