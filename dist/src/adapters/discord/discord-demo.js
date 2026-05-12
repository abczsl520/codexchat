import { createDiscordAdapter } from "./factory.js";
export async function runDiscordConfigDemo(config) {
    return createDiscordAdapter(config).health();
}
