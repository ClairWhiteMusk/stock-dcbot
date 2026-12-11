import { test, expect } from 'vitest';
import { extractStocks, MAX_STOCKS } from '../src/factcheck/extract.js';

const LIST = [
  { code: '2330', name: '台積電', market: 'tse' },
  { code: '2025', name: '千興', market: 'tse' },
  { code: '6488', name: '環球晶', market: 'otc' },
  { code: '2303', name: '聯電', market: 'tse' },
  { code: '9999', name: '台積', market: 'tse' },
];
const codes = (r) => r.map((s) => s.code);

test('MAX_STOCKS 是 3', () => expect(MAX_STOCKS).toBe(3));

test('用代號找到台股', () => {
  expect(extractStocks('2330 今天大漲', LIST)).toEqual([{ market: 'tw', code: '2330', twMarket: 'tse', name: '台積電' }]);
});

test('用名稱找到台股', () => {
  expect(extractStocks('環球晶要噴了', LIST)).toEqual([{ market: 'tw', code: '6488', twMarket: 'otc', name: '環球晶' }]);
});

test('長名稱優先，不會再比對到較短的名稱', () => {
  expect(codes(extractStocks('台積電好強', LIST))).toEqual(['2330']);
});

test('年份不會被當成股票', () => {
  expect(extractStocks('2025年台股很強', LIST)).toEqual([]);
});

test('金額、點數、張數不會被當成股票', () => {
  expect(extractStocks('賺了2303元', LIST)).toEqual([]);
  expect(extractStocks('大盤2330點', LIST)).toEqual([]);
  expect(extractStocks('買2330張', LIST)).toEqual([]);
  expect(extractStocks('漲了2303%', LIST)).toEqual([]);
});

test('不在清單裡的數字不算', () => {
  expect(extractStocks('1234 是什麼', LIST)).toEqual([]);
});

test('同一檔用代號和名稱各提一次只算一次', () => {
  expect(extractStocks('台積電(2330)', LIST)).toHaveLength(1);
});

test('美股全大寫代號', () => {
  expect(extractStocks('我覺得 NVDA 會漲', LIST)).toEqual([{ market: 'us', code: 'NVDA' }]);
});

test('常見縮寫不算美股', () => {
  expect(extractStocks('AI 和 ETF 的 CEO 說 OK', LIST)).toEqual([]);
});

test('加 $ 的縮寫算美股', () => {
  expect(extractStocks('$AI 要飛了', LIST)).toEqual([{ market: 'us', code: 'AI' }]);
});

test('小寫英文不算美股', () => {
  expect(extractStocks('nvda 會漲', LIST)).toEqual([]);
});

test('混在英文單字裡的大寫不算', () => {
  expect(extractStocks('iPhone 很貴', LIST)).toEqual([]);
});

test('最多 3 檔，照出現順序', () => {
  expect(codes(extractStocks('聯電 台積電 NVDA 環球晶', LIST))).toEqual(['2303', '2330', 'NVDA']);
});
