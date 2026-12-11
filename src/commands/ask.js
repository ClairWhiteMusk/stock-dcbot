// /ask：先查問題裡提到的股票報價，交給桌機模型（可以搜尋網路）；桌機沒接就扣每日額度、放進佇列給線上模型
import { getOption } from '../discord.js';
import { getStockList } from '../data/stocklist.js';
import { extractStocks } from '../factcheck/extract.js';
import { buildFacts } from '../factcheck/facts.js';
import { buildAskMessages } from '../ai/askprompt.js';
import { buildAskCardContext } from '../ask/card.js';
import { dispatchToDesktop } from '../ai/dispatch.js';
import { takeAskQuota } from '../ai/quota.js';

export async function ask(interaction, env, now = new Date()) {
  const question = String(getOption(interaction, 'question') ?? '').trim();
  if (!question) return { error: '請輸入問題' };

  const twList = await getStockList(env, now).catch(() => []);
  const facts = await buildFacts(env, extractStocks(question, twList), now);
  const job = {
    kind: 'ask',
    query: question,
    applicationId: env.DISCORD_APPLICATION_ID,
    interactionToken: interaction.token,
    messages: buildAskMessages(question, facts, now),
    card: buildAskCardContext(question, facts),
  };
  if (await dispatchToDesktop(env, job)) return { handedOff: true };

  if (!(await takeAskQuota(env, now))) return { error: '今天的線上額度用完了，等桌機開機再問' };
  try {
    await env.FACTCHECK_QUEUE.send(job);
  } catch (err) {
    console.error('放進佇列失敗', err);
    throw new Error('AI_UNAVAILABLE');
  }
  return { handedOff: true };
}
