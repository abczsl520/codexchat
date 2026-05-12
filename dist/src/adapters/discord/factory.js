import { buildKeychainRef, readSecret } from "../macos/keychain.js";
import { DiscordAdapter } from "./discord-adapter.js";
export function createDiscordAdapter(config, options = {}) {
    const token = readSecret(buildKeychainRef(config.discord.tokenRef)) ?? "";
    return new DiscordAdapter({
        token,
        clientId: config.discord.clientId,
        guildId: config.discord.guildId || undefined,
        allowedUsers: config.discord.allowedUsers,
        allowedChannels: config.discord.allowedChannels,
        textFallback: config.discord.textFallback,
    }, options);
}
