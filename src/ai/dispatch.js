// 把查證／問答工作交給桌機程式；桌機回 202 才算交出去，之後由桌機自己更新 Discord。
// 送到 /v2/jobs：舊版桌機程式不認得這個網址會回 404，工作就改走佇列給線上模型。
export async function dispatchToDesktop(env, job) {
  if (!env.LOCAL_AI_URL) return false;
  const url = `${env.LOCAL_AI_URL.replace(/\/+$/, '')}/v2/jobs`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.LOCAL_AI_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify(job),
      signal: AbortSignal.timeout(4000),
    });
    return res.status === 202;
  } catch {
    return false;
  }
}
