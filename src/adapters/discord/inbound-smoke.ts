import assert from "node:assert/strict";
import { handleTextCommandCandidate, type TextCommandHandleResult } from "./text-command-handler.js";
import type { TextCommandCandidate } from "./text-commands.js";
import type { DiscordTaskInput } from "./types.js";

export type DiscordInboundSmokeResult = {
  ok: boolean;
  handled: TextCommandHandleResult[];
  outbox: Array<{ channelId: string; content: string }>;
  tasks: DiscordTaskInput[];
  approvalStates: Record<string, string>;
};

export async function runDiscordInboundSmoke(): Promise<DiscordInboundSmokeResult> {
  const outbox: Array<{ channelId: string; content: string }> = [];
  const tasks: DiscordTaskInput[] = [];
  const seen = new Set<string>();
  const approvalStates: Record<string, string> = { approval_deny: "NOTIFIED", approval_approve: "NOTIFIED" };
  const handled: TextCommandHandleResult[] = [];
  const runtime = {
    guildId: "guild_smoke",
    allowedUsers: ["user_allowed"],
    allowedChannels: ["parent_channel"],
    markSeen: (id: string) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    },
    isNewEnough: () => true,
    sendChannelMessage: async (channelId: string, content: string) => {
      outbox.push({ channelId, content });
    },
    prepareTaskThread: async (channelId: string, instruction: string, guildId?: string) => ({
      threadId: "thread_created",
      parentChannelId: channelId,
      created: true,
      url: `https://discord.com/channels/${guildId}/thread_created`,
    }),
    onTask: async (input: DiscordTaskInput) => {
      tasks.push(input);
      return "mock run run_inbound_smoke finished: COMPLETED";
    },
    onApprovals: async () =>
      Object.entries(approvalStates)
        .map(([id, state]) => `${id} [${state}] run=run_${id}`)
        .join("\n"),
    onApprovalDecision: async ({ approvalId, decision }: { approvalId: string; decision: "approve" | "deny" }) => {
      approvalStates[approvalId] = decision === "approve" ? "APPROVED" : "DENIED";
      return `✅ approval ${decision === "approve" ? "approved" : "denied"}: ${approvalId}`;
    },
  };

  for (const candidate of candidates()) handled.push(await handleTextCommandCandidate(candidate, runtime));

  assert.equal(handled.filter((item) => item.handled).length, 6);
  assert.equal(handled.some((item) => !item.handled && item.reason === "duplicate"), true);
  assert.equal(handled.some((item) => !item.handled && item.reason === "bot"), true);
  assert.equal(handled.some((item) => !item.handled && item.reason === "user-denied"), true);
  assert.equal(handled.some((item) => !item.handled && item.reason === "channel-denied"), true);
  assert.equal(outbox.some((item) => item.content.includes("Text fallback is working")), true);
  assert.equal(outbox.some((item) => item.content.includes("approval_deny [NOTIFIED]")), true);
  assert.equal(outbox.some((item) => item.content.includes("approval denied: approval_deny")), true);
  assert.equal(outbox.some((item) => item.content.includes("approval approved: approval_approve")), true);
  assert.equal(outbox.some((item) => item.channelId === "parent_channel" && item.content.includes("task thread")), true);
  assert.equal(outbox.some((item) => item.channelId === "thread_created" && item.content.includes("run_inbound_smoke")), true);
  assert.equal(tasks[0]?.channelId, "thread_created");
  assert.equal(tasks[0]?.parentChannelId, "parent_channel");
  assert.equal(tasks[0]?.threadId, "thread_created");
  assert.equal(approvalStates.approval_deny, "DENIED");
  assert.equal(approvalStates.approval_approve, "APPROVED");
  return { ok: true, handled, outbox, tasks, approvalStates };
}

function candidates(): TextCommandCandidate[] {
  return [
    base("m1", "/codexchat status"),
    base("m1", "/codexchat status"),
    { ...base("m2", "/codexchat status"), isBot: true },
    { ...base("m3", "/codexchat status"), userId: "user_denied" },
    { ...base("m4", "/codexchat status"), channelId: "other_channel" },
    { ...base("m5", "/codexchat status"), channelId: "existing_thread", parentChannelId: "parent_channel" },
    base("m6", "/codexchat approvals"),
    base("m7", "/codexchat deny approval_deny"),
    base("m8", "/codexchat approve approval_approve"),
    base("m9", "/codexchat task Print exactly CODEXCHAT_INBOUND_SMOKE_OK and do not modify files."),
  ];
}

function base(id: string, content: string): TextCommandCandidate {
  return {
    id,
    content,
    channelId: "parent_channel",
    guildId: "guild_smoke",
    userId: "user_allowed",
    isBot: false,
    timestamp: new Date().toISOString(),
    source: "rest",
  };
}
