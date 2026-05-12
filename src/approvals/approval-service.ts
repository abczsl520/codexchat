import type { ApprovalDecision, ApprovalRequest } from "./types.js";

export class ApprovalService {
  request(runId: string, reason: string): ApprovalRequest {
    const now = new Date().toISOString();
    return {
      id: `approval_${Date.now()}`,
      runId,
      state: "REQUESTED",
      reason,
      createdAt: now,
      updatedAt: now,
    };
  }

  notify(request: ApprovalRequest): ApprovalRequest {
    return { ...request, state: "NOTIFIED", updatedAt: new Date().toISOString() };
  }

  decide(request: ApprovalRequest, decision: ApprovalDecision): ApprovalRequest {
    return {
      ...request,
      state: decision === "approve" ? "APPROVED" : "DENIED",
      updatedAt: new Date().toISOString(),
    };
  }

  apply(request: ApprovalRequest): ApprovalRequest {
    if (request.state !== "APPROVED") throw new Error(`Cannot apply approval in state ${request.state}`);
    return { ...request, state: "APPLIED", updatedAt: new Date().toISOString() };
  }
}
