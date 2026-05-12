import type { CodexChatConfig } from "../config/types.js";
import { PolicyEngine } from "./policy-engine.js";

export function runPolicyDemo(config: CodexChatConfig): unknown[] {
  const policy = new PolicyEngine(config);
  return [
    policy.evaluateCommand({ subject: {}, projectRoot: process.cwd(), command: "git status --short" }),
    policy.evaluateCommand({ subject: {}, projectRoot: process.cwd(), command: "sudo rm -rf /tmp/demo" }),
  ];
}
