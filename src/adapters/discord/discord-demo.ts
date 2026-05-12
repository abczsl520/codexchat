import type { CodexChatConfig } from "../../core/config/types.js";
import { createDiscordAdapter } from "./factory.js";

export async function runDiscordConfigDemo(config: CodexChatConfig): Promise<unknown> {
  return createDiscordAdapter(config).health();
}
