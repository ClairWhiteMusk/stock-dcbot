// 呼叫 Cloudflare Workers AI 的線上模型
const fail = () => new Error('CLOUD_AI_UNAVAILABLE');

export async function askCloud(env, messages, timeoutMs = 18000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(fail()), timeoutMs);
  });
  try {
    const result = await Promise.race([
      env.AI.run(env.CLOUD_AI_MODEL, { messages, temperature: 0.2, max_tokens: 1500 }),
      timeout,
    ]);
    const content = result?.response ?? result?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) throw fail();
    return content;
  } catch (err) {
    if (err?.message !== 'CLOUD_AI_UNAVAILABLE') console.error('Workers AI 失敗', err);
    throw fail();
  } finally {
    clearTimeout(timer);
  }
}
