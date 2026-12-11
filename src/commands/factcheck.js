// 右鍵「查證」：先交給桌機模型，交不出去就放進佇列給線上模型（src/factcheck/cloudjob.js）
import { getStockList } from '../data/stocklist.js';
import { extractStocks } from '../factcheck/extract.js';
import { buildFacts } from '../factcheck/facts.js';
import { buildCardContext } from '../factcheck/card.js';
import { buildMessages } from '../ai/prompt.js';
import { dispatchToDesktop } from '../ai/dispatch.js';

export const MAX_TEXT = 500;

export async function factcheck(interaction, env, now = new Date()) {
  const msg = interaction.data?.resolved?.messages?.[interaction.data?.target_id];
  let text = (msg?.content ?? '').trim();
  if (!text) return { error: '這則訊息沒有文字可以查證' };
  if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT);

  const twList = await getStockList(env, now).catch(() => []);
  const facts = await buildFacts(env, extractStocks(text, twList), now);
  const messages = buildMessages(text, facts, now);
  const card = buildCardContext(interaction, msg, facts);

  const job = { kind: 'factcheck', query: text, applicationId: env.DISCORD_APPLICATION_ID, interactionToken: interaction.token, messages, card };
  if (await dispatchToDesktop(env, job)) return { handedOff: true };

  try {
    await env.FACTCHECK_QUEUE.send(job);
  } catch (err) {
    console.error('放進佇列失敗', err);
    throw new Error('AI_UNAVAILABLE');
  }
  return { handedOff: true };
}
