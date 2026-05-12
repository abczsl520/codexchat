import { SqliteStore, type StoredApproval } from "../adapters/store/sqlite-store.js";
import type { CodexChatConfig } from "../core/config/types.js";
import { runTask } from "../orchestrator/task-handler.js";

export type ApprovalActionDecision = "approve" | "deny";

export type ApprovalActionResult = {
  ok: boolean;
  error?: string;
  approvalId: string;
  approval?: StoredApproval;
  sourceRun?: unknown;
  resumed?: boolean;
  resumedRunId?: string;
};

export function listApprovals(config: CodexChatConfig, limit = 20): StoredApproval[] {
  const store = new SqliteStore(config);
  try {
    store.migrate();
    return store.listApprovals(limit);
  } finally {
    store.close();
  }
}

export function decideApproval(
  config: CodexChatConfig,
  approvalId: string,
  decision: ApprovalActionDecision,
  actor = "admin",
): ApprovalActionResult {
  const state = decision === "approve" ? "APPROVED" : "DENIED";
  const store = new SqliteStore(config);
  let result: ApprovalActionResult;
  try {
    store.migrate();
    const approval = store.updateApprovalState(approvalId, state);
    if (!approval) return { ok: false, error: "approval not found", approvalId };
    if (state === "DENIED") store.updateRunState(approval.runId, "CANCELLED");
    if (state === "APPROVED") store.updateRunState(approval.runId, "RESULT_READY");
    store.appendAudit({ actor, action: `approval.${state.toLowerCase()}`, target: approval.runId, payload: approval });
    result = { ok: true, approvalId, approval, sourceRun: store.getRun(approval.runId) };
  } finally {
    store.close();
  }
  if (state !== "APPROVED" || !isSourceRun(result.sourceRun)) return result;
  let resumedRunId = "";
  const task = runTask(config, "codex", result.sourceRun.instruction, {
    subject: { userId: actor },
    policyBypass: { approvalId, actor },
    onRunUpdate: (run) => {
      if (!resumedRunId) resumedRunId = run.id;
    },
  });
  task.catch((error) => console.error("CodexChat approval resume failed", error));
  return { ...result, resumed: true, resumedRunId };
}

function isSourceRun(value: unknown): value is { instruction: string } {
  return typeof value === "object" && value !== null && "instruction" in value && typeof value.instruction === "string";
}
