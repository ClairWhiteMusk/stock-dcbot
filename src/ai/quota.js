// /ask 每天（台北時間）用線上模型的次數上限，兩個伺服器合計；剩下的額度留給查證。
// KV 不保證同時寫入的精確度，偶爾多算或少算 1、2 次可以接受。
const DAY_FORMAT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' });
const TTL_SECONDS = 2 * 24 * 60 * 60;

export async function takeAskQuota(env, now, limit = 20) {
  const key = `ask-quota:${DAY_FORMAT.format(now)}`;
  const used = Number(await env.STOCK_KV.get(key)) || 0;
  if (used >= limit) return false;
  await env.STOCK_KV.put(key, String(used + 1), { expirationTtl: TTL_SECONDS });
  return true;
}
