import assert from "node:assert/strict";
import { handleSlashCommand } from "./slash-command-handler.js";
export async function runDiscordSlashSmoke() {
    const replies = [];
    const edits = [];
    const outbox = [];
    const tasks = [];
    const approvalStates = { approval_deny: "NOTIFIED", approval_approve: "NOTIFIED" };
    let deferred = 0;
    const runtime = {
        reply: async (content) => {
            replies.push(content);
        },
        defer: async () => {
            deferred += 1;
        },
        editReply: async (content) => {
            edits.push(content);
        },
        sendChannelMessage: async (channelId, content) => {
            outbox.push({ channelId, content });
        },
        prepareTaskThread: async (channelId, instruction, guildId) => ({
            threadId: "slash_thread",
            parentChannelId: channelId,
            created: true,
            url: `https://discord.com/channels/${guildId}/slash_thread`,
        }),
        onTask: async (input) => {
            tasks.push(input);
            return "mock run run_slash_smoke finished: COMPLETED";
        },
        onApprovals: async () => Object.entries(approvalStates)
            .map(([id, state]) => `${id} [${state}]`)
            .join("\n"),
        onApprovalDecision: async ({ approvalId, decision }) => {
            approvalStates[approvalId] = decision === "approve" ? "APPROVED" : "DENIED";
            return `✅ approval ${decision === "approve" ? "approved" : "denied"}: ${approvalId}`;
        },
    };
    for (const input of slashInputs())
        await handleSlashCommand(input, runtime);
    assert.equal(replies.some((content) => content.includes("Gateway is connected")), true);
    assert.equal(replies.some((content) => content.includes("approval_deny [NOTIFIED]")), true);
    assert.equal(replies.some((content) => content.includes("approval denied: approval_deny")), true);
    assert.equal(replies.some((content) => content.includes("approval approved: approval_approve")), true);
    assert.equal(deferred, 1);
    assert.equal(edits.some((content) => content.includes("slash_thread")), true);
    assert.equal(outbox.some((item) => item.channelId === "slash_thread" && item.content.includes("run_slash_smoke")), true);
    assert.equal(tasks[0]?.channelId, "slash_thread");
    assert.equal(tasks[0]?.parentChannelId, "slash_parent");
    assert.equal(tasks[0]?.threadId, "slash_thread");
    assert.equal(approvalStates.approval_deny, "DENIED");
    assert.equal(approvalStates.approval_approve, "APPROVED");
    return { ok: true, replies, edits, deferred, outbox, tasks, approvalStates };
}
function slashInputs() {
    const base = { userId: "user_allowed", channelId: "slash_parent", guildId: "guild_smoke" };
    return [
        { ...base, id: "s1", subcommand: "status" },
        { ...base, id: "s2", subcommand: "approvals" },
        { ...base, id: "s3", subcommand: "deny", approvalId: "approval_deny" },
        { ...base, id: "s4", subcommand: "approve", approvalId: "approval_approve" },
        { ...base, id: "s5", subcommand: "task", instruction: "Print exactly CODEXCHAT_SLASH_SMOKE_OK and do not modify files." },
    ];
}
