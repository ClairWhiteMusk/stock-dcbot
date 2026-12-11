const API = 'https://discord.com/api/v10';
const EPHEMERAL = 64;

const jsonResponse = (data) =>
  new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });

export const getUserId = (interaction) => interaction.member?.user?.id ?? interaction.user?.id;

export const ephemeral = (content) => jsonResponse({ type: 4, data: { content, flags: EPHEMERAL } });

export const deferred = () => jsonResponse({ type: 5 });

export const pong = () => jsonResponse({ type: 1 });

const webhookUrl = (env, interaction) => `${API}/webhooks/${env.DISCORD_APPLICATION_ID}/${interaction.token}`;

async function call(url, method, body) {
  const init = { method, headers: { 'content-type': 'application/json' } };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await fetch(url, init);
  if (!res.ok) console.error(`Discord ${method} ${url} → ${res.status}`);
  return res;
}

// 回傳 Discord 是否接受這次更新
export async function editOriginal(env, interaction, body) {
  const res = await call(`${webhookUrl(env, interaction)}/messages/@original`, 'PATCH', body);
  return res.ok;
}

// 延遲回應是公開的，第一則後續訊息可能會直接改寫它（flags 失效）。
// 所以先刪掉公開的「思考中…」，再送只有自己看得到的訊息；刪除失敗時改成把錯誤寫進原訊息，至少看得到。
export async function sendEphemeralFollowup(env, interaction, content) {
  const del = await call(`${webhookUrl(env, interaction)}/messages/@original`, 'DELETE');
  if (!del.ok) {
    await editOriginal(env, interaction, { content });
    return;
  }
  await call(webhookUrl(env, interaction), 'POST', { content, flags: EPHEMERAL });
}

// 取指令參數；有 subcommand 時從 options[0].options 找
export function getOption(interaction, name) {
  let opts = interaction.data?.options ?? [];
  if (opts.length && opts[0].type === 1) opts = opts[0].options ?? [];
  return opts.find((o) => o.name === name)?.value;
}

export const getSubcommand = (interaction) => {
  const first = interaction.data?.options?.[0];
  return first?.type === 1 ? first.name : undefined;
};
