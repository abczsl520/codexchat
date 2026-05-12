import { parseTextCommand } from "./text-commands.js";
export async function handleTextCommandCandidate(message, runtime) {
    if (runtime.markSeen && !runtime.markSeen(message.id))
        return { handled: false, reason: "duplicate" };
    if (message.isBot)
        return { handled: false, reason: "bot" };
    if (!isAllowed(message.userId, runtime.allowedUsers))
        return { handled: false, reason: "user-denied" };
    if (!isAllowedChannel(message.channelId, runtime.allowedChannels) && !isAllowedChannel(message.parentChannelId, runtime.allowedChannels)) {
        return { handled: false, reason: "channel-denied" };
    }
    if (runtime.isNewEnough && !runtime.isNewEnough(message))
        return { handled: false, reason: "too-old" };
    const command = parseTextCommand(message.content);
    if (!command)
        return { handled: false, reason: "not-command" };
    runtime.log?.(`CodexChat text command (${message.source}): /codexchat ${command.kind} guild=${message.guildId ?? runtime.guildId ?? "unknown"} channel=${message.channelId} user=${message.userId}`);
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
    if (command.kind !== "task")
        return { handled: false, reason: "not-command" };
    const thread = await runtime.prepareTaskThread(message.channelId, command.instruction, message.guildId ?? runtime.guildId);
    const accepted = `🟡 CodexChat task thread: ${thread.url ?? thread.threadId}\nTask: ${command.instruction}`;
    if (thread.created)
        await runtime.sendChannelMessage(message.channelId, accepted);
    await runtime.sendChannelMessage(thread.threadId, accepted);
    const result = await handleTask({
        instruction: command.instruction,
        userId: message.userId,
        channelId: thread.threadId,
        guildId: message.guildId ?? runtime.guildId,
        parentChannelId: thread.parentChannelId,
        threadId: thread.threadId,
    }, runtime);
    await runtime.sendChannelMessage(thread.threadId, `✅ ${result}`);
    return { handled: true, kind: "task" };
}
function isAllowed(value, allowed) {
    return !allowed || allowed.length === 0 || allowed.includes(value);
}
function isAllowedChannel(value, allowed) {
    if (!value)
        return !allowed || allowed.length === 0;
    return isAllowed(value, allowed);
}
async function handleTask(input, runtime) {
    if (!runtime.onTask)
        return `Queued CodexChat task: ${input.instruction}`;
    return runtime.onTask(input);
}
async function handleApprovals(message, runtime) {
    if (!runtime.onApprovals)
        return "No approval provider configured.";
    return runtime.onApprovals({
        approvalId: "",
        userId: message.userId,
        channelId: message.channelId,
        guildId: message.guildId ?? runtime.guildId,
    });
}
async function handleApprovalDecision(message, runtime, decision, approvalId) {
    if (!runtime.onApprovalDecision)
        return "No approval decision provider configured.";
    return runtime.onApprovalDecision({
        approvalId,
        decision,
        userId: message.userId,
        channelId: message.channelId,
        guildId: message.guildId ?? runtime.guildId,
    });
}
