import type { AgentEvent, AgentHealth, AgentRunInput } from "./types.js";

export interface AgentAdapter {
  readonly name: string;
  health(): Promise<AgentHealth>;
  prepare(input: AgentRunInput): Promise<void>;
  start(input: AgentRunInput): AsyncIterable<AgentEvent>;
  cancel(runId: string): Promise<boolean>;
}
