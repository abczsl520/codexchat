export type DiscordThreadBinding = {
  guildId?: string;
  channelId?: string;
  threadId?: string;
};

export function discordThreadUrl(binding: DiscordThreadBinding): string | null {
  if (!binding.guildId || !binding.threadId) return null;
  return `https://discord.com/channels/${binding.guildId}/${binding.threadId}`;
}
