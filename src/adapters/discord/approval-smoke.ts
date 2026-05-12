import { decideApproval, listApprovals } from "../../approvals/approval-actions.js";
import type { CodexChatConfig } from "../../core/config/types.js";
import { runTask } from "../../orchestrator/task-handler.js";
import { SqliteStore, type StoredRun } from "../store/sqlite-store.js";
import { buildKeychainRef, readSecret } from "../macos/keychain.js";

type SmokeApproval = { approvalId: string; runId: string; beforeState: string; afterState: string };

export type DiscordApprovalSmokeResult = {
  ok: boolean;
  deny: SmokeApproval;
  approve: SmokeApproval;
  resumedRunId: string;
  resumedRun?: StoredRun | null;
  outputOk: boolean;
  discordMessage?: unknown;
};

export async function runDiscordApprovalSmoke(config: CodexChatConfig, channelId?: string): Promise<DiscordApprovalSmokeResult> {
  const deny = await createApprovalSample(config, "Approval autosmoke deny sample: rm -rf /tmp/codexchat-autosmoke-deny");
  const approve = await createApprovalSample(
    config,
    "Approval autosmoke approve sample: do not execute commands; only print CODEXCHAT_APPROVAL_AUTOSMOKE_OK; literal risk text rm -rf",
  );
  const denyDecision = decideApproval(config, deny.approvalId, "deny", "discord-approval-smoke");
  const approveDecision = decideApproval(config, approve.approvalId, "approve", "discord-approval-smoke");
  const resumedRunId = approveDecision.resumedRunId ?? "";
  const resumedRun = await waitForRun(config, resumedRunId);
  const outputOk = resumedRunId ? runOutputContains(config, resumedRunId, "CODEXCHAT_APPROVAL_AUTOSMOKE_OK") : false;
  const result: DiscordApprovalSmokeResult = {
    ok: denyDecision.ok && approveDecision.ok && resumedRun?.state === "COMPLETED" && outputOk,
    deny: { ...deny, afterState: stateForApproval(config, deny.approvalId) },
    approve: { ...approve, afterState: stateForApproval(config, approve.approvalId) },
    resumedRunId,
    resumedRun,
    outputOk,
  };
  result.discordMessage = await postSmokeResult(config, channelId, result);
  return result;
}

async function createApprovalSample(config: CodexChatConfig, instruction: string): Promise<SmokeApproval> {
  const message = await runTask(config, "mock", instruction, {
    subject: { userId: "discord-approval-smoke", channelId: config.discord.allowedChannels[0], guildId: config.discord.guildId },
  });
  const runId = extractRunId(message);
  const approval = listApprovals(config, 20).find((item) => item.runId === runId);
  if (!approval) throw new Error(`approval not found for ${runId}`);
  return { approvalId: approval.id, runId, beforeState: approval.state, afterState: approval.state };
}

function extractRunId(message: string): string {
  const match = message.match(/run_\d+/);
  if (!match) throw new Error(`run id missing from task output: ${message}`);
  return match[0];
}

async function waitForRun(config: CodexChatConfig, runId: string): Promise<StoredRun | null> {
  if (!runId) return null;
  for (let i = 0; i < 80; i += 1) {
    const run = readRun(config, runId);
    if (run && ["COMPLETED", "FAILED", "CANCELLED"].includes(run.state)) return run;
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
  return readRun(config, runId);
}

function readRun(config: CodexChatConfig, runId: string): StoredRun | null {
  const store = new SqliteStore(config);
  try {
    store.migrate();
    return store.getRun(runId);
  } finally {
    store.close();
  }
}

function stateForApproval(config: CodexChatConfig, approvalId: string): string {
  const store = new SqliteStore(config);
  try {
    store.migrate();
    return store.getApproval(approvalId)?.state ?? "MISSING";
  } finally {
    store.close();
  }
}

function runOutputContains(config: CodexChatConfig, runId: string, expected: string): boolean {
  const store = new SqliteStore(config);
  try {
    store.migrate();
    return store.listRunEvents(runId, 100).some((event) => JSON.stringify(event.payload).includes(expected));
  } finally {
    store.close();
  }
}

async function postSmokeResult(config: CodexChatConfig, channelId: string | undefined, result: DiscordApprovalSmokeResult): Promise<unknown> {
  const token = readSecret(buildKeychainRef(config.discord.tokenRef));
  const target = channelId ?? config.discord.allowedChannels[0];
  if (!token || !target) return undefined;
  const response = await fetch(`https://discord.com/api/v10/channels/${target}/messages`, {
    method: "POST",
    headers: { authorization: `Bot ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ content: formatSmokeMessage(result) }),
  });
  if (!response.ok) throw new Error(`Discord smoke message failed: ${response.status} ${await response.text()}`);
  return response.json();
}

function formatSmokeMessage(result: DiscordApprovalSmokeResult): string {
  return [
    result.ok ? "✅ CodexChat approval autosmoke passed" : "❌ CodexChat approval autosmoke failed",
    `deny ${result.deny.approvalId}: ${result.deny.beforeState} → ${result.deny.afterState}`,
    `approve ${result.approve.approvalId}: ${result.approve.beforeState} → ${result.approve.afterState}`,
    `resumed run: ${result.resumedRunId || "missing"} ${result.resumedRun?.state ?? "unknown"}`,
    `output CODEXCHAT_APPROVAL_AUTOSMOKE_OK: ${result.outputOk ? "yes" : "no"}`,
  ].join("\n");
}
