import { Client, GatewayIntentBits, REST, Routes } from "discord.js";
import type { ChatInputCommandInteraction, Message } from "discord.js";
import { DiscordRateLimitError, DiscordTransientNetworkError, type DiscordApiChannel } from "./api-types.js";
import { buildCodexChatCommand } from "./command-builder.js";
import { nextSnowflakeCursor, shouldAdvanceGatewayCursor } from "./cursor.js";
import { DiscordRestClient } from "./rest-client.js";
import { handleSlashCommand } from "./slash-command-handler.js";
import { handleTextCommandCandidate } from "./text-command-handler.js";
import type { TextCommandCandidate } from "./text-commands.js";
import { pollTextCommandChannels } from "./text-poller.js";
import { ensureTaskThread, type DiscordTaskThread } from "./threading.js";
import type { DiscordAdapterHealth, DiscordAdapterOptions, DiscordGatewayConfig } from "./types.js";

export class DiscordAdapter {
  private readonly client: Client;
  private readonly rest: DiscordRestClient;
  private readonly seenTextCommandIds = new Set<string>();
  private readonly channelCursors = new Map<string, string>();
  private textPollStartedAt = 0;
  private cachedTextChannels?: DiscordApiChannel[];
  private textPollTimer?: NodeJS.Timeout;
  private stopped = false;

  constructor(
    private readonly config: DiscordGatewayConfig,
    private readonly options: DiscordAdapterOptions = {},
  ) {
    this.client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages] });
    this.rest = new DiscordRestClient(config.token, () => this.textFallbackConfig().pollIntervalMs * 3);
  }

  async health(): Promise<DiscordAdapterHealth> {
    if (!this.config.token.trim()) return { ok: false, detail: "missing Discord bot token" };
    if (!this.config.clientId.trim()) return { ok: false, detail: "missing Discord client id" };
    return { ok: true, detail: "configured" };
  }

  async registerCommands(): Promise<string> {
    const commands = [buildCodexChatCommand().toJSON()];
    const rest = new REST({ version: "10" }).setToken(this.config.token);
    if (this.config.guildId) {
      await rest.put(Routes.applicationGuildCommands(this.config.clientId, this.config.guildId), { body: commands });
      return `registered guild commands for ${this.config.guildId}`;
    }
    await rest.put(Routes.applicationCommands(this.config.clientId), { body: commands });
    return "registered global commands";
  }

  async loginSmoke(timeoutMs = 15_000): Promise<string> {
    const ready = new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Discord ready timeout")), timeoutMs);
      this.client.once("clientReady", () => {
        clearTimeout(timer);
        resolve(this.client.user?.tag ?? "unknown");
      });
      this.client.once("error", reject);
    });
    await this.client.login(this.config.token);
    try {
      return await ready;
    } finally {
      this.client.destroy();
    }
  }

  async start(): Promise<void> {
    this.client.once("clientReady", () => {
      console.log(`CodexChat Discord ready as ${this.client.user?.tag ?? "unknown"}`);
      this.startTextCommandPoller();
    });
    this.client.on("interactionCreate", async (interaction) => {
      if (!interaction.isChatInputCommand()) return;
      if (interaction.commandName !== "codexchat") return;
      try {
        await this.handleInteraction(interaction);
      } catch (error) {
        console.error("CodexChat interaction failed", error);
        await this.safeInteractionErrorReply(interaction, error);
      }
    });
    this.client.on("messageCreate", async (message) => {
      try {
        await this.maybeHandleGatewayMessage(message);
      } catch (error) {
        console.error("CodexChat messageCreate handling failed", error);
      }
    });
    await this.client.login(this.config.token);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.textPollTimer) clearTimeout(this.textPollTimer);
    this.client.destroy();
  }

  private async handleInteraction(interaction: ChatInputCommandInteraction): Promise<void> {
    const subcommand = interaction.options.getSubcommand(false) ?? "status";
    await handleSlashCommand(
      {
        id: interaction.id,
        subcommand: this.toSlashSubcommand(subcommand),
        userId: interaction.user.id,
        channelId: interaction.channelId,
        guildId: interaction.guildId ?? undefined,
        instruction: subcommand === "task" ? interaction.options.getString("instruction", true) : undefined,
        approvalId: subcommand === "approve" || subcommand === "deny" ? interaction.options.getString("approval_id", true) : undefined,
      },
      {
        log: (entry) => console.log(entry),
        reply: (content) => interaction.reply({ content }).then(() => undefined),
        defer: () => interaction.deferReply().then(() => undefined),
        editReply: (content) => interaction.editReply(content).then(() => undefined),
        sendChannelMessage: (channelId, content) => this.sendChannelMessage(channelId, content),
        prepareTaskThread: (channelId, instruction, guildId) => this.prepareTaskThread(channelId, instruction, guildId),
        onTask: this.options.onTask,
        onApprovals: this.options.onApprovals,
        onApprovalDecision: this.options.onApprovalDecision,
      },
    );
  }

  private async maybeHandleGatewayMessage(message: Message): Promise<void> {
    if (!message.guildId || message.guildId !== this.config.guildId) return;
    if (!shouldAdvanceGatewayCursor(message)) return;
    this.updateChannelCursor(message.channelId, message.id);
    await this.maybeHandleTextCommand({
      id: message.id,
      content: message.content,
      channelId: message.channelId,
      parentChannelId: this.parentChannelIdForMessage(message),
      guildId: message.guildId,
      userId: message.author.id,
      isBot: message.author.bot,
      timestamp: message.createdAt.toISOString(),
      source: "gateway",
    });
  }

  private startTextCommandPoller(): void {
    if (!this.config.guildId) return;
    const fallback = this.textFallbackConfig();
    if (!fallback.enabled) {
      console.log(`CodexChat text fallback poller disabled guild=${this.config.guildId}`);
      return;
    }
    this.textPollStartedAt = Date.now();
    const loop = async () => {
      let nextDelayMs = fallback.pollIntervalMs;
      try {
        await this.pollTextCommands();
      } catch (error) {
        if (error instanceof DiscordRateLimitError) {
          nextDelayMs = Math.max(error.retryAfterMs + 1_000, fallback.pollIntervalMs);
          console.warn(`CodexChat text command poll rate limited; retrying in ${nextDelayMs}ms`);
        } else if (error instanceof DiscordTransientNetworkError) {
          nextDelayMs = Math.max(error.retryAfterMs, fallback.pollIntervalMs);
          console.warn(`${error.message}; retrying in ${nextDelayMs}ms`);
        } else {
          console.error("CodexChat text command poll failed", error);
        }
      }
      if (!this.stopped) this.textPollTimer = setTimeout(() => void loop(), nextDelayMs);
    };
    void loop();
    console.log(
      `CodexChat text fallback poller enabled guild=${this.config.guildId} intervalMs=${fallback.pollIntervalMs} lookbackMs=${fallback.initialLookbackMs}`,
    );
  }

  private async pollTextCommands(): Promise<void> {
    if (!this.config.guildId) return;
    await pollTextCommandChannels({
      guildId: this.config.guildId,
      allowedChannels: this.config.allowedChannels,
      cursors: this.channelCursors,
      fetch: (path) => this.discordFetch(path),
      handleCandidate: (candidate) => this.maybeHandleTextCommand(candidate),
      getCachedGuildTextChannels: () => this.cachedTextChannels,
      setCachedGuildTextChannels: (channels) => {
        this.cachedTextChannels = channels;
      },
    });
  }

  private async maybeHandleTextCommand(message: TextCommandCandidate): Promise<void> {
    await handleTextCommandCandidate(message, {
      guildId: this.config.guildId,
      allowedUsers: this.config.allowedUsers,
      allowedChannels: this.config.allowedChannels,
      markSeen: (messageId) => this.markTextMessageSeen(messageId),
      isNewEnough: (candidate) => this.isNewEnough(candidate),
      log: (entry) => console.log(entry),
      sendChannelMessage: (channelId, content) => this.sendChannelMessage(channelId, content),
      prepareTaskThread: (channelId, instruction, guildId) => this.prepareTaskThread(channelId, instruction, guildId),
      onTask: this.options.onTask,
      onApprovals: this.options.onApprovals,
      onApprovalDecision: this.options.onApprovalDecision,
    });
  }

  private markTextMessageSeen(messageId: string): boolean {
    if (this.seenTextCommandIds.has(messageId)) return false;
    this.seenTextCommandIds.add(messageId);
    while (this.seenTextCommandIds.size > this.textFallbackConfig().maxSeenMessages) {
      const first = this.seenTextCommandIds.values().next().value as string | undefined;
      if (!first) break;
      this.seenTextCommandIds.delete(first);
    }
    return true;
  }

  private updateChannelCursor(channelId: string, messageId: string): void {
    this.channelCursors.set(channelId, nextSnowflakeCursor(this.channelCursors.get(channelId), messageId));
  }

  private isNewEnough(message: Pick<TextCommandCandidate, "timestamp">): boolean {
    if (!message.timestamp) return true;
    return Date.parse(message.timestamp) >= this.textPollStartedAt - this.textFallbackConfig().initialLookbackMs;
  }

  private toSlashSubcommand(value: string): "status" | "task" | "approvals" | "approve" | "deny" {
    if (["task", "approvals", "approve", "deny"].includes(value)) return value as "task" | "approvals" | "approve" | "deny";
    return "status";
  }

  private textFallbackConfig(): Required<NonNullable<DiscordGatewayConfig["textFallback"]>> {
    return {
      enabled: this.config.textFallback?.enabled ?? true,
      pollIntervalMs: this.config.textFallback?.pollIntervalMs ?? 10_000,
      initialLookbackMs: this.config.textFallback?.initialLookbackMs ?? 2_000,
      maxSeenMessages: this.config.textFallback?.maxSeenMessages ?? 1_000,
    };
  }

  private parentChannelIdForMessage(message: Message): string | undefined {
    const channel = message.channel as { isThread?: () => boolean; parentId?: string | null };
    return channel.isThread?.() ? (channel.parentId ?? undefined) : undefined;
  }

  private async prepareTaskThread(channelId: string, instruction: string, guildId?: string): Promise<DiscordTaskThread> {
    try {
      return await ensureTaskThread({
        fetch: (path, init) => this.discordFetch(path, init),
        guildId,
        channelId,
        instruction,
      });
    } catch (error) {
      console.warn(`CodexChat could not create/reuse task thread; falling back to channel ${channelId}:`, error);
      return { threadId: channelId, parentChannelId: undefined, created: false };
    }
  }

  private isAllowedChannel(channelId: string | undefined): boolean {
    const allowed = this.config.allowedChannels ?? [];
    if (!channelId) return allowed.length === 0;
    return allowed.length === 0 || allowed.includes(channelId);
  }

  private isAllowedUser(userId: string): boolean {
    const allowed = this.config.allowedUsers ?? [];
    return allowed.length === 0 || allowed.includes(userId);
  }

  private async safeInteractionErrorReply(interaction: ChatInputCommandInteraction, error: unknown): Promise<void> {
    const message = `❌ CodexChat error: ${error instanceof Error ? error.message : String(error)}`;
    try {
      if (interaction.deferred || interaction.replied) await interaction.editReply(message);
      else await interaction.reply({ content: message });
    } catch (replyError) {
      console.error("CodexChat failed to send error reply", replyError);
    }
  }

  private async sendChannelMessage(channelId: string, content: string): Promise<void> {
    await this.discordFetch(`/channels/${channelId}/messages`, {
      method: "POST",
      body: JSON.stringify({ content }),
    });
    console.log(`CodexChat text fallback reply sent channel=${channelId}`);
  }

  private async discordFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
    return this.rest.fetch<T>(path, init);
  }

}
