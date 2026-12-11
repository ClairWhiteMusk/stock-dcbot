// 呼叫 Cloudflare Workers AI 的線上模型
const fail = () => new Error('CLOUD_AI_UNAVAILABLE');

function contentOf(result) {
  const value = result?.response ?? result?.choices?.[0]?.message?.content;
  // Workers AI 有時會把 JSON 回答先解析成物件
  return value && typeof value === 'object' ? JSON.stringify(value) : value;
}

export async function askCloud(env, messages, timeoutMs = 18000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(fail()), timeoutMs);
  });
  try {
    const result = await Promise.race([
      // 線上模型只有約 10～18 秒；qwen3.8 預設最高思考強度要將近 30 秒，low 實測 11～13 秒
      env.AI.run(env.CLOUD_AI_MODEL, { messages, temperature: 0.2, max_tokens: 1500, reasoning_effort: 'low' }),
      timeout,
    ]);
    const content = contentOf(result);
    if (typeof content !== 'string' || !content.trim()) throw fail();
    return content;
  } catch (err) {
    if (err?.message !== 'CLOUD_AI_UNAVAILABLE') console.error('Workers AI 失敗', err);
    throw fail();
  } finally {
    clearTimeout(timer);
  }
}
