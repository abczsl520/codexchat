import { execFile, spawn } from "node:child_process";
import type { AgentAdapter } from "../../core/agent/adapter.js";
import type { AgentEvent, AgentHealth, AgentRunInput } from "../../core/agent/types.js";
import { redactSecrets } from "../../security/redaction.js";

export class CodexCliAdapter implements AgentAdapter {
  readonly name = "codex-cli";
  private readonly activeRuns = new Map<string, ReturnType<typeof spawn>>();

  constructor(private readonly command = "codex") {}

  async health(): Promise<AgentHealth> {
    return new Promise((resolve) => {
      execFile("which", [this.command], (error, stdout) => {
        if (error) return resolve({ ok: false, name: this.name, detail: `${this.command} missing` });
        resolve({ ok: true, name: this.name, detail: stdout.trim() });
      });
    });
  }

  async prepare(input: AgentRunInput): Promise<void> {
    if (!input.instruction.trim()) throw new Error("instruction is required");
    const health = await this.health();
    if (!health.ok) throw new Error(health.detail);
  }

  async *start(input: AgentRunInput): AsyncIterable<AgentEvent> {
    const args = ["exec", "--json", "--sandbox", "workspace-write", "--cd", input.worktreeRoot, input.instruction];
    const child = spawn(this.command, args, {
      cwd: input.worktreeRoot,
      env: this.buildEnv(),
      stdio: ["ignore", "pipe", "pipe"],
    });
    this.activeRuns.set(input.runId, child);
    yield { type: "agent.shell.requested", command: `${this.command} ${args.slice(0, -1).join(" ")} <instruction>`, risk: "R2" };
    yield* this.streamChild(input, child);
  }

  async cancel(runId: string): Promise<boolean> {
    const child = this.activeRuns.get(runId);
    if (!child) return false;
    child.kill("SIGTERM");
    setTimeout(() => {
      if (!child.killed) child.kill("SIGKILL");
    }, 2_000).unref();
    return true;
  }

  private async *streamChild(input: AgentRunInput, child: ReturnType<typeof spawn>): AsyncIterable<AgentEvent> {
    const queue: AgentEvent[] = [];
    let resolveWake: (() => void) | undefined;
    let closed = false;
    let exitCode: number | null = null;
    let timedOut = false;
    let outputExceeded = false;
    let outputBytes = 0;
    const wake = () => {
      resolveWake?.();
      resolveWake = undefined;
    };
    const push = (event: AgentEvent) => {
      queue.push(event);
      wake();
    };
    const handleChunk = (stream: "stdout" | "stderr", chunk: Buffer | string) => {
      const text = redactSecrets(String(chunk));
      outputBytes += Buffer.byteLength(text);
      if (outputBytes > input.outputLimitBytes) {
        outputExceeded = true;
        push({ type: "agent.error", message: `output limit exceeded (${input.outputLimitBytes} bytes)` });
        child.kill("SIGTERM");
        return;
      }
      for (const event of stream === "stdout" ? this.parseStdout(text) : this.stderrEvents(text)) push(event);
    };
    const timeout = setTimeout(() => {
      timedOut = true;
      push({ type: "agent.error", message: `run timed out after ${input.timeoutMs}ms` });
      child.kill("SIGTERM");
      setTimeout(() => {
        if (!child.killed) child.kill("SIGKILL");
      }, 2_000).unref();
    }, input.timeoutMs);
    const stdout = child.stdout;
    const stderr = child.stderr;
    if (!stdout || !stderr) throw new Error("Codex child stdio was not created");
    stdout.setEncoding("utf8");
    stderr.setEncoding("utf8");
    stdout.on("data", (chunk) => handleChunk("stdout", chunk));
    stderr.on("data", (chunk) => handleChunk("stderr", chunk));
    child.on("error", (error) => push({ type: "agent.error", message: error.message }));
    child.on("close", (code) => {
      exitCode = code;
      closed = true;
      wake();
    });
    try {
      while (!closed || queue.length > 0) {
        if (queue.length > 0) {
          yield queue.shift()!;
          continue;
        }
        await new Promise<void>((resolve) => {
          resolveWake = resolve;
        });
      }
      if (timedOut || outputExceeded) return;
      if (exitCode === 0) yield { type: "agent.done", summary: "Codex CLI completed" };
      else yield { type: "agent.error", message: `Codex CLI exited with ${exitCode}` };
    } finally {
      clearTimeout(timeout);
      this.activeRuns.delete(input.runId);
      if (!closed) child.kill("SIGTERM");
    }
  }

  private *parseStdout(chunk: string): Iterable<AgentEvent> {
    for (const line of chunk.split("\n")) {
      if (!line.trim()) continue;
      yield { type: "agent.shell.output", stream: "stdout", chunk: redactSecrets(line) };
    }
  }

  private *stderrEvents(chunk: string): Iterable<AgentEvent> {
    for (const line of chunk.split("\n")) {
      if (!line.trim()) continue;
      yield { type: "agent.shell.output", stream: "stderr", chunk: redactSecrets(line) };
    }
  }

  private buildEnv(): NodeJS.ProcessEnv {
    return { PATH: process.env.PATH ?? "/usr/bin:/bin:/usr/local/bin", HOME: process.env.HOME };
  }
}
