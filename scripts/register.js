// 把指令註冊到朋友的伺服器（guild commands 會立刻生效）
// 用法：npm run register（會讀 .dev.vars）
import { COMMANDS } from '../src/commands/definitions.js';

const { DISCORD_APPLICATION_ID, DISCORD_GUILD_ID, DISCORD_BOT_TOKEN } = process.env;
const missing = Object.entries({ DISCORD_APPLICATION_ID, DISCORD_GUILD_ID, DISCORD_BOT_TOKEN })
  .filter(([, v]) => !v).map(([k]) => k);
if (missing.length) {
  console.error(`.dev.vars 缺少：${missing.join(', ')}`);
  process.exit(1);
}

const url = `https://discord.com/api/v10/applications/${DISCORD_APPLICATION_ID}/guilds/${DISCORD_GUILD_ID}/commands`;
const res = await fetch(url, {
  method: 'PUT',
  headers: { Authorization: `Bot ${DISCORD_BOT_TOKEN}`, 'content-type': 'application/json' },
  body: JSON.stringify(COMMANDS),
});
const text = await res.text();
if (!res.ok) {
  console.error(`註冊失敗：HTTP ${res.status}\n${text}`);
  process.exit(1);
}
console.log(`已註冊：${JSON.parse(text).map((c) => c.name).join(', ')}`);
