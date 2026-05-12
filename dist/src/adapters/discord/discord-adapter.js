import { Client, GatewayIntentBits, REST, Routes } from "discord.js";
import { DiscordRateLimitError, DiscordTransientNetworkError } from "./api-types.js";
import { buildCodexChatCommand } from "./command-builder.js";
import { nextSnowflakeCursor, shouldAdvanceGatewayCursor } from "./cursor.js";
import { DiscordRestClient } from "./rest-client.js";
import { handleSlashCommand } from "./slash-command-handler.js";
import { handleTextCommandCandidate } from "./text-command-handler.js";
import { pollTextCommandChannels } from "./text-poller.js";
import { ensureTaskThread } from "./threading.js";
export class DiscordAdapter {
    config;
    options;
    client;
    rest;
    seenTextCommandIds = new Set();
    channelCursors = new Map();
    textPollStartedAt = 0;
    cachedTextChannels;
    textPollTimer;
    stopped = false;
    constructor(config, options = {}) {
        this.config = config;
        this.options = options;
        this.client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages] });
        this.rest = new DiscordRestClient(config.token, () => this.textFallbackConfig().pollIntervalMs * 3);
    }
    async health() {
        if (!this.config.token.trim())
            return { ok: false, detail: "missing Discord bot token" };
        if (!this.config.clientId.trim())
            return { ok: false, detail: "missing Discord client id" };
        return { ok: true, detail: "configured" };
    }
    async registerCommands() {
        const commands = [buildCodexChatCommand().toJSON()];
        const rest = new REST({ version: "10" }).setToken(this.config.token);
        if (this.config.guildId) {
            await rest.put(Routes.applicationGuildCommands(this.config.clientId, this.config.guildId), { body: commands });
            return `registered guild commands for ${this.config.guildId}`;
        }
        await rest.put(Routes.applicationCommands(this.config.clientId), { body: commands });
        return "registered global commands";
    }
    async loginSmoke(timeoutMs = 15_000) {
        const ready = new Promise((resolve, reject) => {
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
        }
        finally {
            this.client.destroy();
        }
    }
    async start() {
        this.client.once("clientReady", () => {
            console.log(`CodexChat Discord ready as ${this.client.user?.tag ?? "unknown"}`);
            this.startTextCommandPoller();
        });
        this.client.on("interactionCreate", async (interaction) => {
            if (!interaction.isChatInputCommand())
                return;
            if (interaction.commandName !== "codexchat")
                return;
            try {
                await this.handleInteraction(interaction);
            }
            catch (error) {
                console.error("CodexChat interaction failed", error);
                await this.safeInteractionErrorReply(interaction, error);
            }
        });
        this.client.on("messageCreate", async (message) => {
            try {
                await this.maybeHandleGatewayMessage(message);
            }
            catch (error) {
                console.error("CodexChat messageCreate handling failed", error);
            }
        });
        await this.client.login(this.config.token);
    }
    async stop() {
        this.stopped = true;
        if (this.textPollTimer)
            clearTimeout(this.textPollTimer);
        this.client.destroy();
    }
    async handleInteraction(interaction) {
        const subcommand = interaction.options.getSubcommand(false) ?? "status";
        await handleSlashCommand({
            id: interaction.id,
            subcommand: this.toSlashSubcommand(subcommand),
            userId: interaction.user.id,
            channelId: interaction.channelId,
            guildId: interaction.guildId ?? undefined,
            instruction: subcommand === "task" ? interaction.options.getString("instruction", true) : undefined,
            approvalId: subcommand === "approve" || subcommand === "deny" ? interaction.options.getString("approval_id", true) : undefined,
        }, {
            log: (entry) => console.log(entry),
            reply: (content) => interaction.reply({ content }).then(() => undefined),
            defer: () => interaction.deferReply().then(() => undefined),
            editReply: (content) => interaction.editReply(content).then(() => undefined),
            sendChannelMessage: (channelId, content) => this.sendChannelMessage(channelId, content),
            prepareTaskThread: (channelId, instruction, guildId) => this.prepareTaskThread(channelId, instruction, guildId),
            onTask: this.options.onTask,
            onApprovals: this.options.onApprovals,
            onApprovalDecision: this.options.onApprovalDecision,
        });
    }
    async maybeHandleGatewayMessage(message) {
        if (!message.guildId || message.guildId !== this.config.guildId)
            return;
        if (!shouldAdvanceGatewayCursor(message))
            return;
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
    startTextCommandPoller() {
        if (!this.config.guildId)
            return;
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
            }
            catch (error) {
                if (error instanceof DiscordRateLimitError) {
                    nextDelayMs = Math.max(error.retryAfterMs + 1_000, fallback.pollIntervalMs);
                    console.warn(`CodexChat text command poll rate limited; retrying in ${nextDelayMs}ms`);
                }
                else if (error instanceof DiscordTransientNetworkError) {
                    nextDelayMs = Math.max(error.retryAfterMs, fallback.pollIntervalMs);
                    console.warn(`${error.message}; retrying in ${nextDelayMs}ms`);
                }
                else {
                    console.error("CodexChat text command poll failed", error);
                }
            }
            if (!this.stopped)
                this.textPollTimer = setTimeout(() => void loop(), nextDelayMs);
        };
        void loop();
        console.log(`CodexChat text fallback poller enabled guild=${this.config.guildId} intervalMs=${fallback.pollIntervalMs} lookbackMs=${fallback.initialLookbackMs}`);
    }
    async pollTextCommands() {
        if (!this.config.guildId)
            return;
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
    async maybeHandleTextCommand(message) {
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
    markTextMessageSeen(messageId) {
        if (this.seenTextCommandIds.has(messageId))
            return false;
        this.seenTextCommandIds.add(messageId);
        while (this.seenTextCommandIds.size > this.textFallbackConfig().maxSeenMessages) {
            const first = this.seenTextCommandIds.values().next().value;
            if (!first)
                break;
            this.seenTextCommandIds.delete(first);
        }
        return true;
    }
    updateChannelCursor(channelId, messageId) {
        this.channelCursors.set(channelId, nextSnowflakeCursor(this.channelCursors.get(channelId), messageId));
    }
    isNewEnough(message) {
        if (!message.timestamp)
            return true;
        return Date.parse(message.timestamp) >= this.textPollStartedAt - this.textFallbackConfig().initialLookbackMs;
    }
    toSlashSubcommand(value) {
        if (["task", "approvals", "approve", "deny"].includes(value))
            return value;
        return "status";
    }
    textFallbackConfig() {
        return {
            enabled: this.config.textFallback?.enabled ?? true,
            pollIntervalMs: this.config.textFallback?.pollIntervalMs ?? 10_000,
            initialLookbackMs: this.config.textFallback?.initialLookbackMs ?? 2_000,
            maxSeenMessages: this.config.textFallback?.maxSeenMessages ?? 1_000,
        };
    }
    parentChannelIdForMessage(message) {
        const channel = message.channel;
        return channel.isThread?.() ? (channel.parentId ?? undefined) : undefined;
    }
    async prepareTaskThread(channelId, instruction, guildId) {
        try {
            return await ensureTaskThread({
                fetch: (path, init) => this.discordFetch(path, init),
                guildId,
                channelId,
                instruction,
            });
        }
        catch (error) {
            console.warn(`CodexChat could not create/reuse task thread; falling back to channel ${channelId}:`, error);
            return { threadId: channelId, parentChannelId: undefined, created: false };
        }
    }
    isAllowedChannel(channelId) {
        const allowed = this.config.allowedChannels ?? [];
        if (!channelId)
            return allowed.length === 0;
        return allowed.length === 0 || allowed.includes(channelId);
    }
    isAllowedUser(userId) {
        const allowed = this.config.allowedUsers ?? [];
        return allowed.length === 0 || allowed.includes(userId);
    }
    async safeInteractionErrorReply(interaction, error) {
        const message = `❌ CodexChat error: ${error instanceof Error ? error.message : String(error)}`;
        try {
            if (interaction.deferred || interaction.replied)
                await interaction.editReply(message);
            else
                await interaction.reply({ content: message });
        }
        catch (replyError) {
            console.error("CodexChat failed to send error reply", replyError);
        }
    }
    async sendChannelMessage(channelId, content) {
        await this.discordFetch(`/channels/${channelId}/messages`, {
            method: "POST",
            body: JSON.stringify({ content }),
        });
        console.log(`CodexChat text fallback reply sent channel=${channelId}`);
    }
    async discordFetch(path, init = {}) {
        return this.rest.fetch(path, init);
    }
}
