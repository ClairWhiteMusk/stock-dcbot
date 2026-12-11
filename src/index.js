import { verifyKey } from 'discord-interactions';
import { isAllowed } from './auth.js';
import { ephemeral, deferred, pong, editOriginal, sendEphemeralFollowup } from './discord.js';
import { tw } from './commands/tw.js';
import { us } from './commands/us.js';
import { market } from './commands/market.js';
import { watch } from './commands/watch.js';
import { factcheck } from './commands/factcheck.js';
import { ask } from './commands/ask.js';
import { runCloudJob as defaultRunCloudJob } from './factcheck/cloudjob.js';

const ERROR_MESSAGES = {
  TWSE_UNAVAILABLE: '證交所資料暫時無法取得',
  STOCKLIST_UNAVAILABLE: '台股清單暫時無法取得，請稍後再試',
  FINNHUB_RATE_LIMIT: '美股查詢太頻繁，請一分鐘後再試',
  FINNHUB_UNAVAILABLE: '美股資料暫時無法取得',
  AI_UNAVAILABLE: 'AI 暫時無法使用，請稍後再試',
};
const DEFAULT_ERROR = '查詢失敗，請稍後再試';

export function errorMessage(err) {
  return ERROR_MESSAGES[err?.message] ?? DEFAULT_ERROR;
}

export function createWorker(handlers, { runCloudJob = defaultRunCloudJob } = {}) {
  return {
    // 線上模型的查證／問答工作（wrangler.toml 的 queues.consumers）
    async queue(batch, env) {
      for (const message of batch.messages) {
        await runCloudJob(env, message.body);
        message.ack();
      }
    },

    async fetch(request, env, ctx) {
      if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });

      const body = await request.text();
      const sig = request.headers.get('X-Signature-Ed25519');
      const ts = request.headers.get('X-Signature-Timestamp');
      const valid = sig && ts && (await verifyKey(body, sig, ts, env.DISCORD_PUBLIC_KEY));
      if (!valid) return new Response('Bad request signature', { status: 401 });

      const interaction = JSON.parse(body);
      if (interaction.type === 1) return pong();
      if (interaction.type !== 2) return new Response('Unsupported', { status: 400 });

      if (!isAllowed(interaction, env)) return ephemeral('無權限使用這個機器人');

      const handler = handlers[interaction.data?.name];
      if (!handler) return ephemeral('未知指令');

      const run = async () => {
        try {
          const result = await handler(interaction, env);
          if (result.handedOff) return; // 桌機程式會自己更新訊息
          if (result.error) await sendEphemeralFollowup(env, interaction, result.error);
          else if (!(await editOriginal(env, interaction, result))) {
            await sendEphemeralFollowup(env, interaction, DEFAULT_ERROR);
          }
        } catch (err) {
          console.error(err);
          await sendEphemeralFollowup(env, interaction, errorMessage(err));
        }
      };
      ctx.waitUntil(run());
      return deferred();
    },
  };
}

export const handlers = { tw, us, market, watch, ask, 查證: factcheck };

export default createWorker(handlers);
