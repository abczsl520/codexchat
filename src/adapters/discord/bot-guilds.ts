import type { CodexChatConfig } from "../../core/config/types.js";
import { buildKeychainRef, readSecret } from "../macos/keychain.js";

export type BotGuild = {
  id: string;
  name: string;
};

export async function listBotGuilds(config: CodexChatConfig): Promise<BotGuild[]> {
  const token = readSecret(buildKeychainRef(config.discord.tokenRef));
  if (!token) throw new Error("missing Discord bot token");
  const response = await fetch("https://discord.com/api/v10/users/@me/guilds", {
    headers: { authorization: `Bot ${token}` },
  });
  if (!response.ok) throw new Error(`Discord guild list failed: ${response.status}`);
  const data = (await response.json()) as Array<{ id: string; name: string }>;
  return data.map((guild) => ({ id: guild.id, name: guild.name }));
}
