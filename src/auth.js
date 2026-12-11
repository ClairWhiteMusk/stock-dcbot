// 只要是從指定伺服器（DISCORD_GUILD_ID，可以用逗號隔開填多個）來的指令就可以用；其他伺服器和私訊都不行
export function parseGuildIds(value) {
  return String(value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

export function isAllowed(interaction, env) {
  return Boolean(interaction.guild_id) && parseGuildIds(env.DISCORD_GUILD_ID).includes(interaction.guild_id);
}
