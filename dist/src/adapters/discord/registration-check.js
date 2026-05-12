import { listBotGuilds } from "./bot-guilds.js";
export async function checkConfiguredGuildAccess(config) {
    const guilds = await listBotGuilds(config);
    const configuredGuildId = config.discord.guildId;
    return {
        configuredGuildId,
        hasConfiguredGuild: guilds.some((guild) => guild.id === configuredGuildId),
        botGuilds: guilds,
    };
}
