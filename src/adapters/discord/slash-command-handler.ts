import type { DiscordAdapterOptions, DiscordTaskInput } from "./types.js";
import type { DiscordTaskThread } from "./threading.js";

export type SlashCommandInput = {
  id: string;
  subcommand: "status" | "task" | "approvals" | "approve" | "deny";
  userId: string;
  channelId: string;
  guildId?: string;
  instruction?: string;
  approvalId?: string;
};

export type SlashCommandRuntime = {
  log?: (message: string) => void;
  reply: (content: string) => Promise<void>;
  defer: () => Promise<void>;
  editReply: (content: string) => Promise<void>;
  sendChannelMessage: (channelId: string, content: string) => Promise<void>;
  prepareTaskThread: (channelId: string, instruction: string, guildId?: string) => Promise<DiscordTaskThread>;
  onTask?: DiscordAdapterOptions["onTask"];
  onApprovals?: DiscordAdapterOptions["onApprovals"];
  onApprovalDecision?: DiscordAdapterOptions["onApprovalDecision"];
};

export type SlashCommandHandleResult = { kind: SlashCommandInput["subcommand"]; threadId?: string; content?: string };

export async function handleSlashCommand(input: SlashCommandInput, runtime: SlashCommandRuntime): Promise<SlashCommandHandleResult> {
  runtime.log?.(`CodexChat interaction: /codexchat ${input.subcommand} guild=${input.guildId ?? "dm"} channel=${input.channelId} user=${input.userId}`);
  if (input.subcommand === "approvals") {
    const content = await handleApprovals(input, runtime);
    await runtime.reply(content);
    return { kind: "approvals", content };
  }
  if (input.subcommand === "approve" || input.subcommand === "deny") {
    const content = await handleApprovalDecision(input, runtime, input.subcommand, required(input.approvalId, "approvalId"));
    await runtime.reply(content);
    return { kind: input.subcommand, content };
  }
  if (input.subcommand === "task") return handleSlashTask(input, runtime);

  const content = "✅ CodexChat Gateway is connected. Use `/codexchat task` to run a task.";
  await runtime.reply(content);
  runtime.log?.("CodexChat status replied");
  return { kind: "status", content };
}

async function handleSlashTask(input: SlashCommandInput, runtime: SlashCommandRuntime): Promise<SlashCommandHandleResult> {
  const instruction = required(input.instruction, "instruction");
  await runtime.defer();
  const thread = await runtime.prepareTaskThread(input.channelId, instruction, input.guildId);
  const accepted = `🟡 CodexChat task thread: ${thread.url ?? thread.threadId}\nTask: ${instruction}`;
  await runtime.editReply(accepted);
  await runtime.sendChannelMessage(thread.threadId, accepted);
  const result = await handleTask(
    {
      instruction,
      userId: input.userId,
      channelId: thread.threadId,
      guildId: input.guildId,
      parentChannelId: thread.parentChannelId,
      threadId: thread.threadId,
    },
    runtime,
  );
  const content = `✅ ${result}`;
  runtime.log?.(`CodexChat task completed: instruction=${JSON.stringify(instruction)} result=${JSON.stringify(result)}`);
  await runtime.sendChannelMessage(thread.threadId, content);
  return { kind: "task", threadId: thread.threadId, content };
}

async function handleTask(input: DiscordTaskInput, runtime: SlashCommandRuntime): Promise<string> {
  if (!runtime.onTask) return `Queued CodexChat task: ${input.instruction}`;
  return runtime.onTask(input);
}

async function handleApprovals(input: SlashCommandInput, runtime: SlashCommandRuntime): Promise<string> {
  if (!runtime.onApprovals) return "No approval provider configured.";
  return runtime.onApprovals({
    approvalId: "",
    userId: input.userId,
    channelId: input.channelId,
    guildId: input.guildId,
  });
}

async function handleApprovalDecision(
  input: SlashCommandInput,
  runtime: SlashCommandRuntime,
  decision: "approve" | "deny",
  approvalId: string,
): Promise<string> {
  if (!runtime.onApprovalDecision) return "No approval decision provider configured.";
  return runtime.onApprovalDecision({
    approvalId,
    decision,
    userId: input.userId,
    channelId: input.channelId,
    guildId: input.guildId,
  });
}

function required(value: string | undefined, name: string): string {
  if (!value) throw new Error(`${name} is required`);
  return value;
}
