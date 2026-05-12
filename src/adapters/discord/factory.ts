import { buildKeychainRef, readSecret } from "../macos/keychain.js";
import type { CodexChatConfig } from "../../core/config/types.js";
import { DiscordAdapter } from "./discord-adapter.js";
import type { DiscordAdapterOptions } from "./types.js";

export function createDiscordAdapter(config: CodexChatConfig, options: DiscordAdapterOptions = {}): DiscordAdapter {
  const token = readSecret(buildKeychainRef(config.discord.tokenRef)) ?? "";
  return new DiscordAdapter(
    {
      token,
      clientId: config.discord.clientId,
      guildId: config.discord.guildId || undefined,
      allowedUsers: config.discord.allowedUsers,
      allowedChannels: config.discord.allowedChannels,
      textFallback: config.discord.textFallback,
    },
    options,
  );
}
