// 從訊息文字找出提到的台股與美股
export const MAX_STOCKS = 3;

const TW_CODE = /(?<![0-9A-Za-z])\d{4}[0-9A-Z]{0,2}(?![0-9A-Za-z])/g;
const NOT_STOCK_SUFFIX = new Set(['年', '元', '點', '張', '股', '萬', '億', '%', '％', '塊']);
const US_CODE = /(?<![A-Za-z])(\$?)([A-Z]{1,5})(?![A-Za-z])/g;
const US_STOPWORDS = new Set([
  'I', 'A', 'AI', 'ETF', 'CEO', 'CFO', 'EPS', 'PE', 'PB', 'OK', 'US', 'USA', 'USD', 'TWD', 'NT',
  'GDP', 'CPI', 'IPO', 'ROE', 'YOY', 'QOQ', 'AM', 'PM', 'VS', 'ID', 'APP',
]);

const twStock = (item) => ({ market: 'tw', code: item.code, twMarket: item.market, name: item.name });

export function extractStocks(text, twList) {
  const found = []; // {pos, stock}
  const byCode = new Map(twList.map((i) => [i.code, i]));

  for (const m of text.matchAll(TW_CODE)) {
    const next = text[m.index + m[0].length];
    if (next && NOT_STOCK_SUFFIX.has(next)) continue;
    const item = byCode.get(m[0]);
    if (item) found.push({ pos: m.index, stock: twStock(item) });
  }

  const occupied = [];
  const overlaps = (s, e) => occupied.some(([a, b]) => s < b && a < e);
  const names = twList.filter((i) => i.name && i.name.length >= 2).sort((a, b) => b.name.length - a.name.length);
  for (const item of names) {
    let pos = text.indexOf(item.name);
    while (pos >= 0) {
      const end = pos + item.name.length;
      if (!overlaps(pos, end)) {
        occupied.push([pos, end]);
        found.push({ pos, stock: twStock(item) });
        break;
      }
      pos = text.indexOf(item.name, pos + 1);
    }
  }

  for (const m of text.matchAll(US_CODE)) {
    const [, dollar, code] = m;
    if (!dollar && US_STOPWORDS.has(code)) continue;
    found.push({ pos: m.index, stock: { market: 'us', code } });
  }

  found.sort((a, b) => a.pos - b.pos);
  const seen = new Set();
  const result = [];
  for (const { stock } of found) {
    const key = `${stock.market}:${stock.code}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(stock);
    if (result.length === MAX_STOCKS) break;
  }
  return result;
}
