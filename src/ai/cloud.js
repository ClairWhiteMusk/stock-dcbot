// 呼叫 Cloudflare Workers AI 的線上模型
const fail = () => new Error('CLOUD_AI_UNAVAILABLE');

function contentOf(result) {
  const value = result?.response ?? result?.choices?.[0]?.message?.content;
  // Workers AI 有時會把 JSON 回答先解析成物件
  return value && typeof value === 'object' ? JSON.stringify(value) : value;
}

export async function askCloud(env, messages, timeoutMs = 120000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(fail()), timeoutMs);
  });
  try {
    const result = await Promise.race([
      // 在佇列裡執行，不受 30 秒限制；medium 實測約 27 秒以上，判斷比 low 完整
      env.AI.run(env.CLOUD_AI_MODEL, { messages, temperature: 0.2, max_tokens: 4000, reasoning_effort: 'medium' }),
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
