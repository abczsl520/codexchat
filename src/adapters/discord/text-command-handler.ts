import type { DiscordAdapterOptions, DiscordTaskInput } from "./types.js";
import { parseTextCommand, type TextCommandCandidate } from "./text-commands.js";
import type { DiscordTaskThread } from "./threading.js";

export type TextCommandHandlerRuntime = {
  guildId?: string;
  allowedUsers?: string[];
  allowedChannels?: string[];
  markSeen?: (messageId: string) => boolean;
  isNewEnough?: (message: Pick<TextCommandCandidate, "timestamp">) => boolean;
  log?: (message: string) => void;
  sendChannelMessage: (channelId: string, content: string) => Promise<void>;
  prepareTaskThread: (channelId: string, instruction: string, guildId?: string) => Promise<DiscordTaskThread>;
  onTask?: DiscordAdapterOptions["onTask"];
  onApprovals?: DiscordAdapterOptions["onApprovals"];
  onApprovalDecision?: DiscordAdapterOptions["onApprovalDecision"];
};

export type TextCommandHandleResult =
  | { handled: true; kind: "status" | "approvals" | "approve" | "deny" | "task" }
  | { handled: false; reason: "duplicate" | "bot" | "user-denied" | "channel-denied" | "too-old" | "not-command" };

export async function handleTextCommandCandidate(
  message: TextCommandCandidate,
  runtime: TextCommandHandlerRuntime,
): Promise<TextCommandHandleResult> {
  if (runtime.markSeen && !runtime.markSeen(message.id)) return { handled: false, reason: "duplicate" };
  if (message.isBot) return { handled: false, reason: "bot" };
  if (!isAllowed(message.userId, runtime.allowedUsers)) return { handled: false, reason: "user-denied" };
  if (!isAllowedChannel(message.channelId, runtime.allowedChannels) && !isAllowedChannel(message.parentChannelId, runtime.allowedChannels)) {
    return { handled: false, reason: "channel-denied" };
  }
  if (runtime.isNewEnough && !runtime.isNewEnough(message)) return { handled: false, reason: "too-old" };

  const command = parseTextCommand(message.content);
  if (!command) return { handled: false, reason: "not-command" };
  runtime.log?.(
    `CodexChat text command (${message.source}): /codexchat ${command.kind} guild=${message.guildId ?? runtime.guildId ?? "unknown"} channel=${message.channelId} user=${message.userId}`,
  );

  if (command.kind === "status") {
    await runtime.sendChannelMessage(message.channelId, "✅ CodexChat Gateway is connected. Text fallback is working.");
    return { handled: true, kind: "status" };
  }
  if (command.kind === "approvals") {
    await runtime.sendChannelMessage(message.channelId, await handleApprovals(message, runtime));
    return { handled: true, kind: "approvals" };
  }
  if (command.kind === "approve" || command.kind === "deny") {
    await runtime.sendChannelMessage(message.channelId, await handleApprovalDecision(message, runtime, command.kind, command.approvalId));
    return { handled: true, kind: command.kind };
  }
  if (command.kind !== "task") return { handled: false, reason: "not-command" };

  const thread = await runtime.prepareTaskThread(message.channelId, command.instruction, message.guildId ?? runtime.guildId);
  const accepted = `🟡 CodexChat task thread: ${thread.url ?? thread.threadId}\nTask: ${command.instruction}`;
  if (thread.created) await runtime.sendChannelMessage(message.channelId, accepted);
  await runtime.sendChannelMessage(thread.threadId, accepted);
  const result = await handleTask(
    {
      instruction: command.instruction,
      userId: message.userId,
      channelId: thread.threadId,
      guildId: message.guildId ?? runtime.guildId,
      parentChannelId: thread.parentChannelId,
      threadId: thread.threadId,
    },
    runtime,
  );
  await runtime.sendChannelMessage(thread.threadId, `✅ ${result}`);
  return { handled: true, kind: "task" };
}

function isAllowed(value: string, allowed: string[] | undefined): boolean {
  return !allowed || allowed.length === 0 || allowed.includes(value);
}

function isAllowedChannel(value: string | undefined, allowed: string[] | undefined): boolean {
  if (!value) return !allowed || allowed.length === 0;
  return isAllowed(value, allowed);
}

async function handleTask(input: DiscordTaskInput, runtime: TextCommandHandlerRuntime): Promise<string> {
  if (!runtime.onTask) return `Queued CodexChat task: ${input.instruction}`;
  return runtime.onTask(input);
}

async function handleApprovals(message: TextCommandCandidate, runtime: TextCommandHandlerRuntime): Promise<string> {
  if (!runtime.onApprovals) return "No approval provider configured.";
  return runtime.onApprovals({
    approvalId: "",
    userId: message.userId,
    channelId: message.channelId,
    guildId: message.guildId ?? runtime.guildId,
  });
}

async function handleApprovalDecision(
  message: TextCommandCandidate,
  runtime: TextCommandHandlerRuntime,
  decision: "approve" | "deny",
  approvalId: string,
): Promise<string> {
  if (!runtime.onApprovalDecision) return "No approval decision provider configured.";
  return runtime.onApprovalDecision({
    approvalId,
    decision,
    userId: message.userId,
    channelId: message.channelId,
    guildId: message.guildId ?? runtime.guildId,
  });
}
