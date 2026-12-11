// 從訊息文字找出提到的台股與美股
export const MAX_STOCKS = 3;

// 前面不能是小數點、區間符號（12.2002、2002-2008 的後半）
const TW_CODE = /(?<![0-9A-Za-z.\-/])\d{4}[0-9A-Z]{0,2}(?![0-9A-Za-z])/g;
// 後面（可隔空白）接這些字就是年份、金額、數量，不是股票
const NOT_STOCK_SUFFIX = /^\s*[年元點張股萬億%％塊]/;
// 後面接小數點、區間符號再接數字（2002.5、2002-2008、2002/2025）
const NUMBER_CONTINUES = /^[.\-/]\d/;

// 前後不能接字母、數字或 & +（Q3、5G、S&P、T+2）
const US_CODE = /(?<![A-Za-z0-9&])(\$?)([A-Z]{1,5})(?![A-Za-z0-9&+])/g;
const US_STOPWORDS = new Set([
  'AI', 'ETF', 'CEO', 'CFO', 'EPS', 'PE', 'PB', 'OK', 'US', 'USA', 'USD', 'TWD', 'NT',
  'GDP', 'CPI', 'IPO', 'ROE', 'YOY', 'QOQ', 'AM', 'PM', 'VS', 'ID', 'APP',
  'IT', 'GPU', 'CPU', 'EV', 'PC', 'TV', 'AR', 'VR', 'API', 'FED', 'EU', 'HBM',
]);

// 兩個字的公司名稱很多是常見詞（世界、全新、統一、地球），
// 所以前後都要像在講股票才算：旁邊不是漢字，或是下面這些字
const HAN = /\p{Script=Han}/u;
const SHORT_NAME_BEFORE = new Set([...'買賣抱空加存套和跟與了']);
const SHORT_NAME_AFTER = new Set([...'漲跌股營收盤今昨現目季財噴崩和跟與']);
const boundaryOk = (ch, allowed) => ch === undefined || !HAN.test(ch) || allowed.has(ch);
function shortNameInContext(text, start, end) {
  return boundaryOk(text[start - 1], SHORT_NAME_BEFORE) && boundaryOk(text[end], SHORT_NAME_AFTER);
}

const twStock = (item) => ({ market: 'tw', code: item.code, twMarket: item.market, name: item.name });

export function extractStocks(text, twList) {
  const found = []; // {pos, stock}
  const byCode = new Map(twList.map((i) => [i.code, i]));

  for (const m of text.matchAll(TW_CODE)) {
    const rest = text.slice(m.index + m[0].length);
    if (NOT_STOCK_SUFFIX.test(rest) || NUMBER_CONTINUES.test(rest)) continue;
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
      if (!overlaps(pos, end) && (item.name.length > 2 || shortNameInContext(text, pos, end))) {
        occupied.push([pos, end]);
        found.push({ pos, stock: twStock(item) });
        break;
      }
      pos = text.indexOf(item.name, pos + 1);
    }
  }

  for (const m of text.matchAll(US_CODE)) {
    const [, dollar, code] = m;
    if (!dollar && (code.length < 2 || US_STOPWORDS.has(code))) continue;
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
