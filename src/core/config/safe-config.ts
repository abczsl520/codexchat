import type { CodexChatConfig } from "./types.js";

export function safeConfig(config: CodexChatConfig): unknown {
  return {
    app: config.app,
    paths: config.paths,
    policy: config.policy,
    discord: {
      enabled: config.discord.enabled,
      tokenRef: config.discord.tokenRef,
      clientId: config.discord.clientId ? "configured" : "missing",
      guildId: config.discord.guildId ? "configured" : "optional/missing",
      allowedGuilds: config.discord.allowedGuilds,
      allowedChannels: config.discord.allowedChannels,
      allowedUsers: config.discord.allowedUsers,
      textFallback: config.discord.textFallback,
    },
    codex: config.codex,
  };
}
