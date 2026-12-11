// 查證和 /ask 卡片共用的零件。Worker 和桌機程式共用，不能用到 Workers 專屬 API。

// 把 [文字](網址) 拆成「文字 (網址)」：卡片是公開的，不能讓訊息、模型或網頁藏一個偽裝的連結
// 巢狀的 [[a](b)](網址) 拆一次還會剩一個連結，所以拆到沒有變化為止，最後再把殘留的 "](" 斷開
export function defang(s) {
  let prev;
  do {
    prev = s;
    s = s.replace(/\[([^\]]*)\]\(([^)]*)\)/g, '$1 ($2)');
  } while (s !== prev);
  return s.replace(/\]\s*\(/g, '] (');
}

// 用字元切，不會把 emoji 切成一半
export function truncate(s, max) {
  const chars = Array.from(s);
  return chars.length > max ? chars.slice(0, max).join('') + '…' : s;
}

const SEARCH_NOTES = { none: '', ok: '・已搜尋網路', failed: '・搜尋服務沒有回應' };

export function footerText(kind, source, searchStatus = 'none') {
  const verb = kind === 'ask' ? '回答' : '判斷';
  if (source === 'cloud') {
    const who = kind === 'ask' ? '目前使用線上模型回答' : '目前使用線上模型';
    return `${who}（有每日額度限制）・未搜尋網路・AI ${verb}僅供參考`;
  }
  return `由桌機模型${verb}${SEARCH_NOTES[searchStatus] ?? ''}・AI ${verb}僅供參考`;
}

const MAX_TITLE = 60;
const MAX_FIELD = 1024; // Discord embed 欄位內容上限

export function sourcesField(sources) {
  const lines = sources.map((s) => `${defang(truncate(s.title, MAX_TITLE))} — ${s.url}`);
  while (lines.length && lines.join('\n').length > MAX_FIELD) lines.pop();
  return lines.length ? { name: '參考來源', value: lines.join('\n') } : null;
}
