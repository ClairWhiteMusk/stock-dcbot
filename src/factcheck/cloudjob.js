// 佇列的背景處理：問線上模型，想完再更新 Discord 上的「思考中…」。
// 佇列的處理時間上限約 15 分鐘，不受回覆 Discord 後 30 秒的限制。線上模型不能搜尋網路。
import { askCloud } from '../ai/cloud.js';
import { jobKind, renderJob, failedMessage } from '../ai/jobs.js';
import { editOriginal, sendEphemeralFollowup } from '../discord.js';

export async function runCloudJob(env, job) {
  const discordEnv = { DISCORD_APPLICATION_ID: job.applicationId };
  const interaction = { token: job.interactionToken };
  try {
    const card = renderJob(job, await askCloud(env, job.messages), 'cloud');
    if (!card) throw new Error('線上模型回傳的格式無法解析');
    if (!(await editOriginal(discordEnv, interaction, { embeds: [card] }))) {
      throw new Error('Discord 拒絕更新');
    }
  } catch (err) {
    console.error('線上模型處理失敗', err?.message ?? err);
    const message = failedMessage(jobKind(job) ?? 'factcheck', 'cloud');
    await sendEphemeralFollowup(discordEnv, interaction, message).catch(() => {});
  }
}
