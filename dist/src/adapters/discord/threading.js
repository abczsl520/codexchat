const THREAD_TYPES = new Set([10, 11, 12]);
export async function ensureTaskThread(input) {
    const channel = await input.fetch(`/channels/${input.channelId}`);
    if (THREAD_TYPES.has(channel.type)) {
        return {
            threadId: channel.id,
            parentChannelId: channel.parent_id ?? undefined,
            created: false,
            url: threadUrl(input.guildId, channel.id),
        };
    }
    const thread = await input.fetch(`/channels/${input.channelId}/threads`, {
        method: "POST",
        body: JSON.stringify({
            name: threadName(input.instruction),
            type: 11,
            auto_archive_duration: 1440,
        }),
    });
    return {
        threadId: thread.id,
        parentChannelId: input.channelId,
        created: true,
        url: threadUrl(input.guildId, thread.id),
    };
}
export function isThreadChannelType(type) {
    return THREAD_TYPES.has(type);
}
export function threadUrl(guildId, threadId) {
    if (!guildId || !threadId)
        return undefined;
    return `https://discord.com/channels/${guildId}/${threadId}`;
}
function threadName(instruction) {
    const compact = instruction.replace(/\s+/g, " ").trim().slice(0, 72) || "CodexChat task";
    return `codex · ${compact}`.slice(0, 90);
}
