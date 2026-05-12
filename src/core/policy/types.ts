export type RiskLevel = "R0" | "R1" | "R2" | "R3" | "R4" | "R5" | "R6" | "R7" | "R8" | "R9";

export type PolicySubject = {
  userId?: string;
  guildId?: string;
  channelId?: string;
};

export type CommandPolicyInput = {
  subject: PolicySubject;
  projectRoot: string;
  command: string;
};

export type PolicyDecision = {
  allowed: boolean;
  risk: RiskLevel;
  needsApproval: boolean;
  reasons: string[];
};
