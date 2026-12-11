// 把指令註冊到 DISCORD_GUILD_ID 裡的每個伺服器（可以用逗號隔開填多個）
// 用法：npm run register（會讀 .dev.vars）
import { COMMANDS } from '../src/commands/definitions.js';
import { parseGuildIds } from '../src/auth.js';
import { registerCommands } from './register-lib.js';

const { DISCORD_APPLICATION_ID, DISCORD_GUILD_ID, DISCORD_BOT_TOKEN } = process.env;
const missing = Object.entries({ DISCORD_APPLICATION_ID, DISCORD_GUILD_ID, DISCORD_BOT_TOKEN })
  .filter(([, v]) => !v).map(([k]) => k);
if (missing.length) {
  console.error(`.dev.vars 缺少：${missing.join(', ')}`);
  process.exit(1);
}

const { ok, failed } = await registerCommands({
  appId: DISCORD_APPLICATION_ID,
  guildIds: parseGuildIds(DISCORD_GUILD_ID),
  botToken: DISCORD_BOT_TOKEN,
  commands: COMMANDS,
});
const names = COMMANDS.map((c) => c.name).join(', ');
for (const id of ok) console.log(`已註冊到伺服器 ${id}：${names}`);
for (const f of failed) console.error(`伺服器 ${f.guildId} 註冊失敗：HTTP ${f.status}\n${f.body}`);
if (failed.length) process.exit(1);
