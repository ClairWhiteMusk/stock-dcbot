// 只要是從指定伺服器（DISCORD_GUILD_ID）來的指令就可以用；其他伺服器和私訊都不行
export function isAllowed(interaction, env) {
  const guildId = (env.DISCORD_GUILD_ID ?? '').trim();
  return Boolean(guildId) && interaction.guild_id === guildId;
}
