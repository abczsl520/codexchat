import { buildKeychainRef, readSecret } from "../macos/keychain.js";
import type { CodexChatConfig } from "../../core/config/types.js";
import { listBotGuilds } from "./bot-guilds.js";
import { DiscordRestClient } from "./rest-client.js";
import { ensureTaskThread } from "./threading.js";

type DiscordChannel = {
  id: string;
  name?: string;
  type: number;
};

type DiscordCommand = {
  id: string;
  name: string;
  description?: string;
};

function tokenFor(config: CodexChatConfig): string {
  const token = readSecret(buildKeychainRef(config.discord.tokenRef));
  if (!token) throw new Error("missing Discord bot token");
  return token;
}

async function discordFetch<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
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
  return (await response.json()) as T;
}

export async function diagnoseDiscordGuild(config: CodexChatConfig): Promise<unknown> {
  const token = tokenFor(config);
  const guilds = await listBotGuilds(config);
  const hasConfiguredGuild = guilds.some((guild) => guild.id === config.discord.guildId);
  const channels = hasConfiguredGuild
    ? await discordFetch<DiscordChannel[]>(token, `/guilds/${config.discord.guildId}/channels`)
    : [];
  const commands = hasConfiguredGuild
    ? await discordFetch<DiscordCommand[]>(
        token,
        `/applications/${config.discord.clientId}/guilds/${config.discord.guildId}/commands`,
      )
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

export async function createDiscordThreadSmoke(config: CodexChatConfig, channelId?: string): Promise<unknown> {
  const token = tokenFor(config);
  const targetChannelId = await resolveTextChannel(config, token, channelId);
  const rest = new DiscordRestClient(token, () => 30_000);
  const thread = await ensureTaskThread({
    fetch: (path, init) => rest.fetch(path, init),
    guildId: config.discord.guildId,
    channelId: targetChannelId,
    instruction: `CODEXCHAT_THREAD_SMOKE_${Date.now()}`,
  });
  const message = await rest.fetch<{ id: string; channel_id: string }>(`/channels/${thread.threadId}/messages`, {
    method: "POST",
    body: JSON.stringify({ content: "✅ CodexChat thread smoke: bot can create and post in a task thread." }),
  });
  return { ...thread, messageId: message.id, channelId: message.channel_id, guildId: config.discord.guildId };
}

export async function sendDiscordTestMessage(
  config: CodexChatConfig,
  message: string,
  channelId?: string,
): Promise<unknown> {
  const token = tokenFor(config);
  const targetChannelId = await resolveTextChannel(config, token, channelId);
  const result = await discordFetch<{ id: string; channel_id: string }>(token, `/channels/${targetChannelId}/messages`, {
    method: "POST",
    body: JSON.stringify({ content: message }),
  });
  return { messageId: result.id, channelId: result.channel_id, guildId: config.discord.guildId };
}

async function resolveTextChannel(config: CodexChatConfig, token: string, channelId?: string): Promise<string> {
  if (channelId) return channelId;
  if (config.discord.allowedChannels[0]) return config.discord.allowedChannels[0];
  const channels = await discordFetch<DiscordChannel[]>(token, `/guilds/${config.discord.guildId}/channels`);
  const targetChannelId = channels.find((channel) => channel.type === 0 || channel.type === 5)?.id;
  if (!targetChannelId) throw new Error(`No text channel found in guild ${config.discord.guildId}`);
  return targetChannelId;
}
