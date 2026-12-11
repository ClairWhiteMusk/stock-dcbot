// 把指令註冊到每個伺服器（guild commands 會立刻生效）。一個伺服器失敗不影響其他的。
export async function registerCommands({ appId, guildIds, botToken, commands, fetchImpl = fetch }) {
  const ok = [];
  const failed = [];
  for (const guildId of guildIds) { // 依序註冊，避免 Discord 限流
    const res = await fetchImpl(`https://discord.com/api/v10/applications/${appId}/guilds/${guildId}/commands`, {
      method: 'PUT',
      headers: { Authorization: `Bot ${botToken}`, 'content-type': 'application/json' },
      body: JSON.stringify(commands),
    });
    const body = await res.text();
    if (res.ok) ok.push(guildId);
    else failed.push({ guildId, status: res.status, body });
  }
  return { ok, failed };
}
