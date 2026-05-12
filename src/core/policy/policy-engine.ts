import type { CodexChatConfig } from "../config/types.js";
import { resolveUserPath } from "../../utils/paths.js";
import { riskAtLeast, scoreCommandRisk } from "./risk.js";
import type { CommandPolicyInput, PolicyDecision } from "./types.js";

export class PolicyEngine {
  constructor(private readonly config: CodexChatConfig) {}

  evaluateCommand(input: CommandPolicyInput): PolicyDecision {
    const reasons: string[] = [];
    const risk = scoreCommandRisk(input.command);
    reasons.push(...risk.reasons);
    this.checkDiscordSubject(input, reasons);
    this.checkProjectPath(input.projectRoot, reasons);
    const needsApproval = riskAtLeast(risk.risk, this.config.policy.requireApprovalRiskAtLeast);
    return {
      allowed: reasons.length === 0 || needsApproval,
      risk: risk.risk,
      needsApproval,
      reasons,
    };
  }

  private checkDiscordSubject(input: CommandPolicyInput, reasons: string[]): void {
    const { discord } = this.config;
    if (discord.allowedUsers.length > 0 && input.subject.userId && !discord.allowedUsers.includes(input.subject.userId)) {
      reasons.push("user is not allowlisted");
    }
    if (discord.allowedChannels.length > 0 && input.subject.channelId && !discord.allowedChannels.includes(input.subject.channelId)) {
      reasons.push("channel is not allowlisted");
    }
  }

  private checkProjectPath(projectRoot: string, reasons: string[]): void {
    const root = resolveUserPath(projectRoot);
    for (const denied of this.config.policy.deniedPaths) {
      const deniedPath = resolveUserPath(denied);
      if (root === deniedPath || root.startsWith(`${deniedPath}/`)) reasons.push(`project path denied: ${denied}`);
    }
  }
}
