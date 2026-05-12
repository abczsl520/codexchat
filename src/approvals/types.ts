import type { ApprovalState } from "../core/session/states.js";

export type ApprovalRequest = {
  id: string;
  runId: string;
  state: ApprovalState;
  reason: string;
  createdAt: string;
  updatedAt: string;
};

export type ApprovalDecision = "approve" | "deny";
