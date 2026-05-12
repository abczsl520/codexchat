export async function handleSlashCommand(input, runtime) {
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
    if (input.subcommand === "task")
        return handleSlashTask(input, runtime);
    const content = "✅ CodexChat Gateway is connected. Use `/codexchat task` to run a task.";
    await runtime.reply(content);
    runtime.log?.("CodexChat status replied");
    return { kind: "status", content };
}
async function handleSlashTask(input, runtime) {
    const instruction = required(input.instruction, "instruction");
    await runtime.defer();
    const thread = await runtime.prepareTaskThread(input.channelId, instruction, input.guildId);
    const accepted = `🟡 CodexChat task thread: ${thread.url ?? thread.threadId}\nTask: ${instruction}`;
    await runtime.editReply(accepted);
    await runtime.sendChannelMessage(thread.threadId, accepted);
    const result = await handleTask({
        instruction,
        userId: input.userId,
        channelId: thread.threadId,
        guildId: input.guildId,
        parentChannelId: thread.parentChannelId,
        threadId: thread.threadId,
    }, runtime);
    const content = `✅ ${result}`;
    runtime.log?.(`CodexChat task completed: instruction=${JSON.stringify(instruction)} result=${JSON.stringify(result)}`);
    await runtime.sendChannelMessage(thread.threadId, content);
    return { kind: "task", threadId: thread.threadId, content };
}
async function handleTask(input, runtime) {
    if (!runtime.onTask)
        return `Queued CodexChat task: ${input.instruction}`;
    return runtime.onTask(input);
}
async function handleApprovals(input, runtime) {
    if (!runtime.onApprovals)
        return "No approval provider configured.";
    return runtime.onApprovals({
        approvalId: "",
        userId: input.userId,
        channelId: input.channelId,
        guildId: input.guildId,
    });
}
async function handleApprovalDecision(input, runtime, decision, approvalId) {
    if (!runtime.onApprovalDecision)
        return "No approval decision provider configured.";
    return runtime.onApprovalDecision({
        approvalId,
        decision,
        userId: input.userId,
        channelId: input.channelId,
        guildId: input.guildId,
    });
}
function required(value, name) {
    if (!value)
        throw new Error(`${name} is required`);
    return value;
}
