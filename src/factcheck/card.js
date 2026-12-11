// 查證結果卡片。Worker 和桌機程式共用，不能用到 Workers 專屬 API 或 src/data/。

const FACT_LABELS = {
  correct: '✅ 正確', partial: '⚠️ 部分正確', wrong: '❌ 錯誤', unknown: '❓ 無法確認', none: '➖ 沒有事實陳述',
};
const LOGIC_LABELS = {
  sound: '✅ 成立', weak: '⚠️ 有漏洞', flawed: '❌ 不成立', unknown: '❓ 無法判斷', none: '➖ 沒有推論',
};

const RED = 0xC62828;
const YELLOW = 0xF9A825;
const GRAY = 0x9E9E9E;
const GREEN = 0x2E7D32;

// 數字越大越差；none 不參與比較
const SEVERITY = { correct: 1, sound: 1, unknown: 2, partial: 3, weak: 3, wrong: 4, flawed: 4 };
const COLOR_BY_SEVERITY = { 0: GRAY, 1: GREEN, 2: GRAY, 3: YELLOW, 4: RED };

const FOOTERS = {
  local: '由桌機模型判斷・AI 判斷僅供參考',
  cloud: '目前使用線上模型（有每日額度限制）・AI 判斷僅供參考',
};

const MAX_EXCERPT = 100;

// 把 [文字](網址) 拆成「文字 (網址)」：卡片是公開的，不能讓訊息或模型藏一個偽裝的連結
const defang = (s) => s.replace(/\[([^\]]*)\]\(([^)]*)\)/g, '$1 ($2)');

const line = (labels, part) =>
  part.note ? `${labels[part.verdict]} — ${defang(part.note)}` : labels[part.verdict];

export function buildCardContext(interaction, msg, facts) {
  const flat = msg.content.trim().replace(/\s*\n+\s*/g, ' ');
  const chars = Array.from(flat); // 用字元切，不會把 emoji 切成一半
  const excerpt = chars.length > MAX_EXCERPT ? chars.slice(0, MAX_EXCERPT).join('') + '…' : flat;
  const guild = interaction.guild_id ?? '@me';
  const channel = msg.channel_id ?? interaction.channel_id;
  return { excerpt, link: `https://discord.com/channels/${guild}/${channel}/${msg.id}`, facts };
}

export function buildCard(result, ctx, source) {
  const severity = Math.max(SEVERITY[result.fact.verdict] ?? 0, SEVERITY[result.logic.verdict] ?? 0);
  const fields = [
    { name: '事實', value: line(FACT_LABELS, result.fact) },
    { name: '推論', value: line(LOGIC_LABELS, result.logic) },
  ];
  if (ctx.facts.length) fields.push({ name: '參考數據', value: ctx.facts.join('\n') });
  fields.push({ name: '原訊息', value: `> ${defang(ctx.excerpt)}\n[查看原訊息](${ctx.link})` });
  return {
    title: '🔍 查證結果',
    color: COLOR_BY_SEVERITY[severity],
    fields,
    footer: { text: FOOTERS[source] },
  };
}
