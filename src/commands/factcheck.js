// 右鍵「查證」：先交給桌機模型，交不出去就用線上模型
import { getStockList } from '../data/stocklist.js';
import { extractStocks } from '../factcheck/extract.js';
import { buildFacts } from '../factcheck/facts.js';
import { buildCardContext, buildCard } from '../factcheck/card.js';
import { buildMessages, parseVerdict } from '../ai/prompt.js';
import { dispatchToDesktop } from '../ai/dispatch.js';
import { askCloud } from '../ai/cloud.js';

export const MAX_TEXT = 500;

// Worker 背景工作上限約 30 秒，整段控制在 27 秒內
const BUDGET_MS = 27000;
const CLOUD_MAX_MS = 18000;
const CLOUD_MIN_MS = 5000;

export async function factcheck(interaction, env, now = new Date()) {
  const start = Date.now();
  const msg = interaction.data?.resolved?.messages?.[interaction.data?.target_id];
  let text = (msg?.content ?? '').trim();
  if (!text) return { error: '這則訊息沒有文字可以查證' };
  if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT);

  const twList = await getStockList(env, now).catch(() => []);
  const facts = await buildFacts(env, extractStocks(text, twList), now);
  const messages = buildMessages(text, facts, now);
  const card = buildCardContext(interaction, msg, facts);

  const job = { applicationId: env.DISCORD_APPLICATION_ID, interactionToken: interaction.token, messages, card };
  if (await dispatchToDesktop(env, job)) return { handedOff: true };

  const timeout = Math.min(CLOUD_MAX_MS, Math.max(CLOUD_MIN_MS, BUDGET_MS - (Date.now() - start)));
  let result;
  try {
    result = parseVerdict(await askCloud(env, messages, timeout));
  } catch {
    result = null;
  }
  if (!result) throw new Error('AI_UNAVAILABLE');
  return { embeds: [buildCard(result, card, 'cloud')] };
}
