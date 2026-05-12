import type { RiskLevel } from "./types.js";

const HIGH_RISK_PATTERNS: Array<[RegExp, RiskLevel, string]> = [
  [/\bsudo\b/, "R8", "sudo requires explicit approval"],
  [/\brm\s+-rf\b/, "R9", "recursive force deletion is dangerous"],
  [/curl\b.*\|\s*(bash|sh)/, "R8", "curl pipe shell is dangerous"],
  [/wget\b.*\|\s*(bash|sh)/, "R8", "wget pipe shell is dangerous"],
  [/\bchmod\s+777\b/, "R6", "chmod 777 weakens permissions"],
  [/\bdd\s+if=/, "R9", "dd can destroy disks"],
  [/\bmkfs\b/, "R9", "mkfs can destroy filesystems"],
];

export function scoreCommandRisk(command: string): { risk: RiskLevel; reasons: string[] } {
  const reasons: string[] = [];
  let risk: RiskLevel = "R1";
  for (const [pattern, level, reason] of HIGH_RISK_PATTERNS) {
    if (!pattern.test(command)) continue;
    risk = maxRisk(risk, level);
    reasons.push(reason);
  }
  if (command.includes("../")) {
    risk = maxRisk(risk, "R4");
    reasons.push("relative parent path requires review");
  }
  return { risk, reasons };
}

export function maxRisk(a: RiskLevel, b: RiskLevel): RiskLevel {
  return Number(a.slice(1)) >= Number(b.slice(1)) ? a : b;
}

export function riskAtLeast(actual: RiskLevel, threshold: string): boolean {
  const expected = Number(threshold.replace(/^R/, ""));
  return Number(actual.slice(1)) >= expected;
}
