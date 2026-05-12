import { resolveUserPath } from "../../utils/paths.js";
import { riskAtLeast, scoreCommandRisk } from "./risk.js";
export class PolicyEngine {
    config;
    constructor(config) {
        this.config = config;
    }
    evaluateCommand(input) {
        const reasons = [];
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
    checkDiscordSubject(input, reasons) {
        const { discord } = this.config;
        if (discord.allowedUsers.length > 0 && input.subject.userId && !discord.allowedUsers.includes(input.subject.userId)) {
            reasons.push("user is not allowlisted");
        }
        if (discord.allowedChannels.length > 0 && input.subject.channelId && !discord.allowedChannels.includes(input.subject.channelId)) {
            reasons.push("channel is not allowlisted");
        }
    }
    checkProjectPath(projectRoot, reasons) {
        const root = resolveUserPath(projectRoot);
        for (const denied of this.config.policy.deniedPaths) {
            const deniedPath = resolveUserPath(denied);
            if (root === deniedPath || root.startsWith(`${deniedPath}/`))
                reasons.push(`project path denied: ${denied}`);
        }
    }
}
