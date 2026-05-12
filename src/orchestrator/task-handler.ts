import { CodexCliAdapter } from "../adapters/codex/codex-cli-adapter.js";
import { MockAgentAdapter } from "../adapters/codex/mock-agent-adapter.js";
import { SqliteStore } from "../adapters/store/sqlite-store.js";
import { ApprovalService } from "../approvals/approval-service.js";
import type { ApprovalRequest } from "../approvals/types.js";
import type { AgentAdapter } from "../core/agent/adapter.js";
import type { AgentEvent, AgentRunInput } from "../core/agent/types.js";
import type { CodexChatConfig } from "../core/config/types.js";
import { PolicyEngine } from "../core/policy/policy-engine.js";
import type { PolicySubject } from "../core/policy/types.js";
import type { RunRecord } from "../core/session/run.js";
import type { RunState } from "../core/session/states.js";
import { discordThreadUrl, type DiscordThreadBinding } from "../discord/thread-links.js";
import { redactSecrets } from "../security/redaction.js";
import { runDemo, type PreflightGateContext, type RunObserver } from "./demo-runner.js";
import { createGitWorktreeEnvironment } from "./run-environment.js";

export type AgentAdapterMode = "mock" | "codex";
export type RunTaskOptions = RunObserver & {
  subject?: PolicySubject;
  discord?: DiscordThreadBinding;
  policyBypass?: { approvalId: string; actor: string };
};

export function createAgentAdapter(config: CodexChatConfig, mode: AgentAdapterMode): AgentAdapter {
  if (mode === "codex") return new CodexCliAdapter(config.codex.command);
  return new MockAgentAdapter();
}

export async function runTask(
  config: CodexChatConfig,
  mode: AgentAdapterMode,
  instruction: string,
  options: RunTaskOptions = {},
): Promise<string> {
  const store = new SqliteStore(config);
  try {
    store.migrate();
    const observer = createPersistenceObserver(store, mode, options);
    const result = await runDemo(createAgentAdapter(config, mode), instruction, {
      observer,
      createEnvironment: (run) => createGitWorktreeEnvironment(config, run),
      beforeAgentPrepare: (context) => enforcePolicy(config, store, mode, options.subject ?? {}, options.policyBypass, context),
    });
    return formatRunResult(config, mode, result.runId, result.finalState, options.discord);
  } finally {
    store.close();
  }
}

function formatRunResult(
  config: CodexChatConfig,
  mode: AgentAdapterMode,
  runId: string,
  finalState: string,
  discord?: DiscordThreadBinding,
): string {
  const links = runLinks(config, runId, discord);
  const suffix = `\nAdmin: ${links.admin}\nEvents: ${links.events}${links.thread ? `\nThread: ${links.thread}` : ""}`;
  if (finalState === "AWAITING_APPROVAL") return `${mode} run ${runId} awaiting approval${suffix}`;
  if (finalState === "FAILED") return `${mode} run ${runId} failed${suffix}`;
  return `${mode} run ${runId} finished: ${finalState}${suffix}`;
}

async function enforcePolicy(
  config: CodexChatConfig,
  store: SqliteStore,
  mode: AgentAdapterMode,
  subject: PolicySubject,
  bypass: RunTaskOptions["policyBypass"],
  context: PreflightGateContext,
): Promise<RunState | void> {
  const decision = new PolicyEngine(config).evaluateCommand({
    subject,
    projectRoot: context.input.worktreeRoot,
    command: context.input.instruction,
  });
  store.appendAudit({
    actor: subject.userId ?? "system",
    action: "policy.evaluated",
    target: context.run.id,
    payload: safeJson({ mode, decision }),
  });
  if (!decision.allowed) {
    await context.emit({ type: "agent.error", message: `policy denied: ${decision.reasons.join("; ") || "not allowed"}` });
    return "FAILED";
  }
  if (!decision.needsApproval) return;
  if (bypass) {
    store.appendAudit({
      actor: bypass.actor,
      action: "policy.approval_bypass",
      target: context.run.id,
      payload: safeJson({ approvalId: bypass.approvalId, decision }),
    });
    return;
  }
  const reason = `Risk ${decision.risk} requires approval: ${decision.reasons.join("; ") || context.input.instruction}`;
  const approval = createApproval(context.run.id, reason);
  store.upsertApproval(approval);
  store.appendAudit({
    actor: subject.userId ?? "system",
    action: "approval.requested",
    target: context.run.id,
    payload: safeJson({ approval, decision }),
  });
  await context.emit({ type: "agent.approval.required", reason });
  return "AWAITING_APPROVAL";
}

function createPersistenceObserver(store: SqliteStore, mode: AgentAdapterMode, next: RunTaskOptions): RunObserver {
  let lastState: string | null = null;
  let eventCount = 0;
  return {
    onRunUpdate: async (run) => {
      store.upsertRun({ ...run, ...next.discord });
      if (run.state !== lastState) {
        lastState = run.state;
        appendRunAudit(store, mode, run, "run.state", { state: run.state });
      }
      if (run.state === "COMPLETED" || run.state === "FAILED" || run.state === "CANCELLED") {
        appendRunAudit(store, mode, run, `run.${run.state.toLowerCase()}`, { finalState: run.state, eventCount });
      }
      await next.onRunUpdate?.(run);
    },
    onEvent: async (run, event) => {
      eventCount += 1;
      store.appendRunEvent(run.id, safeEvent(event));
      await next.onEvent?.(run, event);
    },
  };
}

function createApproval(runId: string, reason: string): ApprovalRequest {
  const now = new Date().toISOString();
  return new ApprovalService().notify({
    id: `approval_${Date.now()}`,
    runId,
    state: "REQUESTED",
    reason,
    createdAt: now,
    updatedAt: now,
  });
}

function runLinks(config: CodexChatConfig, runId: string, discord?: DiscordThreadBinding): { admin: string; events: string; thread: string | null } {
  const admin = `http://${config.app.adminBind}:${config.app.adminPort}`;
  return { admin, events: `${admin}/api/runs/${encodeURIComponent(runId)}/events`, thread: discordThreadUrl(discord ?? {}) };
}

function appendRunAudit(store: SqliteStore, mode: AgentAdapterMode, run: RunRecord, action: string, extra: Record<string, unknown>): void {
  store.appendAudit({
    actor: "system",
    action,
    target: run.id,
    payload: safeJson({ mode, instruction: run.instruction, ...extra }),
  });
}

function safeEvent(event: AgentEvent): AgentEvent {
  return safeJson(event) as AgentEvent;
}

function safeJson(value: unknown): unknown {
  return JSON.parse(redactSecrets(JSON.stringify(value)));
}
