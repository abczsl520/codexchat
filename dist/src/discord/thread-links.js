export function discordThreadUrl(binding) {
    if (!binding.guildId || !binding.threadId)
        return null;
    return `https://discord.com/channels/${binding.guildId}/${binding.threadId}`;
}
