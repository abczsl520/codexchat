import { SqliteStore } from "../adapters/store/sqlite-store.js";
import { runTask } from "../orchestrator/task-handler.js";
export function listApprovals(config, limit = 20) {
    const store = new SqliteStore(config);
    try {
        store.migrate();
        return store.listApprovals(limit);
    }
    finally {
        store.close();
    }
}
export function decideApproval(config, approvalId, decision, actor = "admin") {
    const state = decision === "approve" ? "APPROVED" : "DENIED";
    const store = new SqliteStore(config);
    let result;
    try {
        store.migrate();
        const approval = store.updateApprovalState(approvalId, state);
        if (!approval)
            return { ok: false, error: "approval not found", approvalId };
        if (state === "DENIED")
            store.updateRunState(approval.runId, "CANCELLED");
        if (state === "APPROVED")
            store.updateRunState(approval.runId, "RESULT_READY");
        store.appendAudit({ actor, action: `approval.${state.toLowerCase()}`, target: approval.runId, payload: approval });
        result = { ok: true, approvalId, approval, sourceRun: store.getRun(approval.runId) };
    }
    finally {
        store.close();
    }
    if (state !== "APPROVED" || !isSourceRun(result.sourceRun))
        return result;
    let resumedRunId = "";
    const task = runTask(config, "codex", result.sourceRun.instruction, {
        subject: { userId: actor },
        policyBypass: { approvalId, actor },
        onRunUpdate: (run) => {
            if (!resumedRunId)
                resumedRunId = run.id;
        },
    });
    task.catch((error) => console.error("CodexChat approval resume failed", error));
    return { ...result, resumed: true, resumedRunId };
}
function isSourceRun(value) {
    return typeof value === "object" && value !== null && "instruction" in value && typeof value.instruction === "string";
}
