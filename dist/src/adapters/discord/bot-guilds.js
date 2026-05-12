import { buildKeychainRef, readSecret } from "../macos/keychain.js";
export async function listBotGuilds(config) {
    const token = readSecret(buildKeychainRef(config.discord.tokenRef));
    if (!token)
        throw new Error("missing Discord bot token");
    const response = await fetch("https://discord.com/api/v10/users/@me/guilds", {
        headers: { authorization: `Bot ${token}` },
    });
    if (!response.ok)
        throw new Error(`Discord guild list failed: ${response.status}`);
    const data = (await response.json());
    return data.map((guild) => ({ id: guild.id, name: guild.name }));
}
