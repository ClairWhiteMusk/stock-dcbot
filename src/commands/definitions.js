const STRING = 3;
const SUB = 1;
const MESSAGE = 3;

const symbolOpt = (description) => ({ name: 'symbol', description, type: STRING, required: true });

export const COMMANDS = [
  { name: 'tw', description: '查台股即時報價', options: [symbolOpt('股票代號或名稱，例如 2330 或 台積電')] },
  { name: 'us', description: '查美股即時報價', options: [symbolOpt('股票代號，例如 AAPL')] },
  { name: 'market', description: '大盤總覽（台股指數＋美股 ETF）' },
  {
    name: 'watch',
    description: '我的自選股',
    options: [
      { name: 'add', description: '加入自選股', type: SUB, options: [symbolOpt('台股代號／名稱或美股代號')] },
      { name: 'remove', description: '移除自選股', type: SUB, options: [symbolOpt('台股代號／名稱或美股代號')] },
      { name: 'list', description: '列出自選股報價', type: SUB },
    ],
  },
  {
    name: 'ask',
    description: '問 AI 問題（會先查報價和搜尋網路）',
    options: [{ name: 'question', description: '你的問題', type: STRING, required: true, max_length: 300 }],
  },
  // 訊息指令（右鍵 → 應用程式），沒有 description 和參數
  { name: '查證', type: MESSAGE },
];
