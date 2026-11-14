import { getOption } from '../discord.js';
import { fetchUsQuote } from '../data/finnhub.js';
import { quoteEmbed } from '../format.js';

export async function us(interaction, env, now = new Date()) {
  const symbol = getOption(interaction, 'symbol');
  const quote = await fetchUsQuote(symbol, env.FINNHUB_API_KEY);
  if (!quote) return { error: `找不到「${String(symbol).trim().toUpperCase()}」` };
  return { embeds: [quoteEmbed(quote, now)] };
}
