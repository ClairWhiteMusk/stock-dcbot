// 佇列的背景處理：問線上模型，想完再更新 Discord 上的「思考中…」。
// 佇列的處理時間上限約 15 分鐘，不受回覆 Discord 後 30 秒的限制。
import { askCloud } from '../ai/cloud.js';
import { parseVerdict } from '../ai/prompt.js';
import { buildCard } from './card.js';
import { editOriginal, sendEphemeralFollowup } from '../discord.js';

const FAILED_MESSAGE = 'AI 暫時無法使用，請稍後再試';

export async function runCloudJob(env, job) {
  const discordEnv = { DISCORD_APPLICATION_ID: job.applicationId };
  const interaction = { token: job.interactionToken };
  try {
    const result = parseVerdict(await askCloud(env, job.messages));
    if (!result) throw new Error('線上模型回傳的格式無法解析');
    if (!(await editOriginal(discordEnv, interaction, { embeds: [buildCard(result, job.card, 'cloud')] }))) {
      throw new Error('Discord 拒絕更新');
    }
  } catch (err) {
    console.error('線上查證失敗', err?.message ?? err);
    await sendEphemeralFollowup(discordEnv, interaction, FAILED_MESSAGE).catch(() => {});
  }
}
