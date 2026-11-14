import { isTwMarketOpen, isUsMarketOpen } from './markethours.js';

export const COLOR_UP = 0xE53935;
export const COLOR_DOWN = 0x43A047;
export const COLOR_FLAT = 0x9E9E9E;

const nf = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const intf = new Intl.NumberFormat('en-US');

export const formatNumber = (n) => nf.format(n);

const arrow = (change) => (change > 0 ? '▲' : change < 0 ? '▼' : '—');
const color = (change) => (change > 0 ? COLOR_UP : change < 0 ? COLOR_DOWN : COLOR_FLAT);
const signedPct = (p) => `${p > 0 ? '+' : ''}${p.toFixed(2)}%`;
const label = (q, sep) => (q.name && q.name !== q.symbol ? `${q.name}${sep}${q.symbol}` : q.symbol);

function marketStatus(q, now) {
  if (q.noTrade) return '尚無成交，顯示昨收';
  const open = q.market === 'us' ? isUsMarketOpen(now) : isTwMarketOpen(now);
  return open ? '盤中' : '已收盤';
}

export function quoteEmbed(q, now) {
  const fields = [];
  if (q.volume != null) {
    fields.push({ name: '成交量', value: `${intf.format(q.volume)}${q.market === 'tw' ? ' 張' : ''}`, inline: true });
  }
  return {
    title: q.name && q.name !== q.symbol ? `${q.name} (${q.symbol})` : q.symbol,
    description: `**${formatNumber(q.price)}**  ${arrow(q.change)} ${formatNumber(Math.abs(q.change))} (${signedPct(q.changePercent)})`,
    color: color(q.change),
    fields,
    footer: { text: marketStatus(q, now) },
  };
}

export function listEmbed(title, quotes, now) {
  return {
    title,
    description: quotes
      .map((q) => (q.missing
        ? `${label(q, ' ')}　—`
        : `${label(q, ' ')}　${formatNumber(q.price)}　${arrow(q.change)} ${signedPct(q.changePercent)}`))
      .join('\n'),
    color: COLOR_FLAT,
  };
}
