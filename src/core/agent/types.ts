export type AgentRunInput = {
  runId: string;
  projectRoot: string;
  worktreeRoot: string;
  instruction: string;
  contextMessages: string[];
  model?: string;
  timeoutMs: number;
  outputLimitBytes: number;
  allowedPaths: string[];
  approvalMode: "manual" | "auto";
};

export type AgentEvent =
  | { type: "agent.plan"; message: string }
  | { type: "agent.shell.requested"; command: string; risk: string }
  | { type: "agent.shell.output"; stream: "stdout" | "stderr"; chunk: string }
  | { type: "agent.file.changed"; path: string; summary: string }
  | { type: "agent.diff.ready"; summary: string }
  | { type: "agent.approval.required"; reason: string }
  | { type: "agent.error"; message: string }
  | { type: "agent.done"; summary: string };

export type AgentHealth = {
  ok: boolean;
  name: string;
  detail: string;
};
