import { buildKeychainRef, readSecret } from "../macos/keychain.js";
import { listBotGuilds } from "./bot-guilds.js";
import { DiscordRestClient } from "./rest-client.js";
import { ensureTaskThread } from "./threading.js";
function tokenFor(config) {
    const token = readSecret(buildKeychainRef(config.discord.tokenRef));
    if (!token)
        throw new Error("missing Discord bot token");
    return token;
}
async function discordFetch(token, path, init = {}) {
    const response = await fetch(`https://discord.com/api/v10${path}`, {
        ...init,
        headers: {
            authorization: `Bot ${token}`,
            "content-type": "application/json",
            ...(init.headers ?? {}),
        },
    });
    if (!response.ok) {
        const text = await response.text();
        throw new Error(`Discord API ${path} failed: ${response.status} ${text}`);
    }
    return (await response.json());
}
export async function diagnoseDiscordGuild(config) {
    const token = tokenFor(config);
    const guilds = await listBotGuilds(config);
    const hasConfiguredGuild = guilds.some((guild) => guild.id === config.discord.guildId);
    const channels = hasConfiguredGuild
        ? await discordFetch(token, `/guilds/${config.discord.guildId}/channels`)
        : [];
    const commands = hasConfiguredGuild
        ? await discordFetch(token, `/applications/${config.discord.clientId}/guilds/${config.discord.guildId}/commands`)
        : [];
    return {
        configuredGuildId: config.discord.guildId,
        hasConfiguredGuild,
        botGuilds: guilds,
        textChannels: channels
            .filter((channel) => channel.type === 0 || channel.type === 5)
            .map((channel) => ({ id: channel.id, name: channel.name, type: channel.type })),
        commands: commands.map((command) => ({ id: command.id, name: command.name, description: command.description })),
    };
}
export async function createDiscordThreadSmoke(config, channelId) {
    const token = tokenFor(config);
    const targetChannelId = await resolveTextChannel(config, token, channelId);
    const rest = new DiscordRestClient(token, () => 30_000);
    const thread = await ensureTaskThread({
        fetch: (path, init) => rest.fetch(path, init),
        guildId: config.discord.guildId,
        channelId: targetChannelId,
        instruction: `CODEXCHAT_THREAD_SMOKE_${Date.now()}`,
    });
    const message = await rest.fetch(`/channels/${thread.threadId}/messages`, {
        method: "POST",
        body: JSON.stringify({ content: "✅ CodexChat thread smoke: bot can create and post in a task thread." }),
    });
    return { ...thread, messageId: message.id, channelId: message.channel_id, guildId: config.discord.guildId };
}
export async function sendDiscordTestMessage(config, message, channelId) {
    const token = tokenFor(config);
    const targetChannelId = await resolveTextChannel(config, token, channelId);
    const result = await discordFetch(token, `/channels/${targetChannelId}/messages`, {
        method: "POST",
        body: JSON.stringify({ content: message }),
    });
    return { messageId: result.id, channelId: result.channel_id, guildId: config.discord.guildId };
}
async function resolveTextChannel(config, token, channelId) {
    if (channelId)
        return channelId;
    if (config.discord.allowedChannels[0])
        return config.discord.allowedChannels[0];
    const channels = await discordFetch(token, `/guilds/${config.discord.guildId}/channels`);
    const targetChannelId = channels.find((channel) => channel.type === 0 || channel.type === 5)?.id;
    if (!targetChannelId)
        throw new Error(`No text channel found in guild ${config.discord.guildId}`);
    return targetChannelId;
}
