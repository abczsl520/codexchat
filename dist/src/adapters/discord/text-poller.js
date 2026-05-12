import { nextSnowflakeCursor } from "./cursor.js";
export async function pollTextCommandChannels(runtime) {
    const channels = await getTextPollChannels(runtime);
    const requestedPaths = [];
    let processedMessages = 0;
    for (const channel of channels) {
        const after = runtime.cursors.get(channel.id);
        const path = `/channels/${channel.id}/messages?limit=10${after ? `&after=${after}` : ""}`;
        requestedPaths.push(path);
        const messages = await runtime.fetch(path);
        for (const message of [...messages].reverse()) {
            runtime.cursors.set(channel.id, nextSnowflakeCursor(runtime.cursors.get(channel.id), message.id));
            processedMessages += 1;
            await runtime.handleCandidate({
                id: message.id,
                content: message.content,
                channelId: message.channel_id,
                parentChannelId: channel.parent_id ?? undefined,
                guildId: message.guild_id ?? runtime.guildId,
                userId: message.author.id,
                isBot: message.author.bot,
                timestamp: message.timestamp,
                source: "rest",
            });
        }
    }
    return { channels, requestedPaths, processedMessages };
}
export async function getTextPollChannels(runtime) {
    const allowed = runtime.allowedChannels ?? [];
    const base = allowed.length > 0 ? allowed.map((id) => ({ id, type: 0 })) : await cachedGuildTextChannels(runtime);
    const active = await runtime.fetch(`/guilds/${runtime.guildId}/threads/active`);
    return [...base, ...active.threads.filter((thread) => isAllowedChannel(thread.parent_id ?? thread.id, allowed))];
}
function isAllowedChannel(channelId, allowed) {
    if (!channelId)
        return allowed.length === 0;
    return allowed.length === 0 || allowed.includes(channelId);
}
async function cachedGuildTextChannels(runtime) {
    const cached = runtime.getCachedGuildTextChannels?.();
    if (cached)
        return cached;
    const channels = await runtime.fetch(`/guilds/${runtime.guildId}/channels`);
    const textChannels = channels.filter((channel) => channel.type === 0 || channel.type === 5);
    runtime.setCachedGuildTextChannels?.(textChannels);
    return textChannels;
}
