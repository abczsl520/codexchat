import type { AgentAdapter } from "../../core/agent/adapter.js";
import type { AgentEvent, AgentHealth, AgentRunInput } from "../../core/agent/types.js";

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class MockAgentAdapter implements AgentAdapter {
  readonly name = "mock-agent";

  async health(): Promise<AgentHealth> {
    return { ok: true, name: this.name, detail: "Mock adapter ready" };
  }

  async prepare(_input: AgentRunInput): Promise<void> {
    return;
  }

  async *start(input: AgentRunInput): AsyncIterable<AgentEvent> {
    yield { type: "agent.plan", message: `Plan for: ${input.instruction}` };
    await delay(50);
    yield { type: "agent.shell.requested", command: "git status --short", risk: "R1" };
    await delay(50);
    yield { type: "agent.shell.output", stream: "stdout", chunk: " M README.md\n" };
    await delay(50);
    yield { type: "agent.file.changed", path: "README.md", summary: "Would update project documentation" };
    await delay(50);
    yield { type: "agent.diff.ready", summary: "Mock diff ready: README.md" };
    await delay(50);
    yield { type: "agent.done", summary: "Mock run completed without touching files" };
  }

  async cancel(_runId: string): Promise<boolean> {
    return true;
  }
}
