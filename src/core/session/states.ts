export const RUN_STATES = [
  "CREATED",
  "PENDING",
  "PREFLIGHT",
  "AWAITING_APPROVAL",
  "QUEUED",
  "STARTING",
  "RUNNING",
  "AWAITING_RUNTIME_APPROVAL",
  "TESTING",
  "RESULT_READY",
  "PR_CREATED",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
  "EXPIRED",
] as const;

export type RunState = (typeof RUN_STATES)[number];

export const APPROVAL_STATES = [
  "REQUESTED",
  "NOTIFIED",
  "APPROVED",
  "DENIED",
  "EXPIRED",
  "SUPERSEDED",
  "APPLIED",
] as const;

export type ApprovalState = (typeof APPROVAL_STATES)[number];
