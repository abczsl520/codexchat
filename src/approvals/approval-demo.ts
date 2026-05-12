import type { CodexChatConfig } from "../core/config/types.js";
import { AuditService } from "../audit/audit-service.js";
import { ApprovalService } from "./approval-service.js";

export function runApprovalDemo(config: CodexChatConfig): unknown {
  const approvals = new ApprovalService();
  const audit = new AuditService(config);
  const requested = approvals.request("run_demo", "R9 command requires explicit approval");
  const notified = approvals.notify(requested);
  const approved = approvals.decide(notified, "approve");
  const applied = approvals.apply(approved);
  const hash = audit.append("local", "approval.applied", applied.id, applied);
  return { requested, notified, approved, applied, auditHash: hash };
}
