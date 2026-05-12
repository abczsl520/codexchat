import type { AgentAdapter } from "../core/agent/adapter.js";
import type { AgentEvent, AgentRunInput } from "../core/agent/types.js";
import { createRun, transitionRun, type RunRecord } from "../core/session/run.js";
import type { RunState } from "../core/session/states.js";
import type { RunEnvironment } from "./run-environment.js";

export type DemoResult = {
  runId: string;
  events: AgentEvent[];
  finalState: string;
};

export type RunObserver = {
  onRunUpdate?: (run: RunRecord) => void | Promise<void>;
  onEvent?: (run: RunRecord, event: AgentEvent) => void | Promise<void>;
};

export type PreflightGateContext = {
  run: RunRecord;
  input: AgentRunInput;
  emit: (event: AgentEvent) => Promise<void>;
};

export type RunDemoOptions = {
  observer?: RunObserver;
  createEnvironment?: (run: RunRecord) => Promise<RunEnvironment>;
  beforeAgentPrepare?: (context: PreflightGateContext) => Promise<RunState | void>;
};

function fallbackEnvironment(): RunEnvironment {
  return {
    projectRoot: process.cwd(),
    worktreeRoot: process.cwd(),
    allowedPaths: [process.cwd()],
    timeoutMs: 30_000,
    outputLimitBytes: 1_000_000,
    cleanup: async () => undefined,
  };
}

function buildInput(runId: string, instruction: string, env: RunEnvironment): AgentRunInput {
  return {
    runId,
    projectRoot: env.projectRoot,
    worktreeRoot: env.worktreeRoot,
    instruction,
    contextMessages: [],
    timeoutMs: env.timeoutMs,
    outputLimitBytes: env.outputLimitBytes,
    allowedPaths: env.allowedPaths,
    approvalMode: "manual",
  };
}

async function notifyRun(observer: RunObserver | undefined, run: RunRecord): Promise<void> {
  await observer?.onRunUpdate?.(run);
}

async function notifyEvent(observer: RunObserver | undefined, run: RunRecord, event: AgentEvent): Promise<void> {
  await observer?.onEvent?.(run, event);
}

async function transitionAndNotify(
  observer: RunObserver | undefined,
  run: RunRecord,
  state: RunState,
): Promise<RunRecord> {
  const next = transitionRun(run, state);
  await notifyRun(observer, next);
  return next;
}

export async function runDemo(
  agent: AgentAdapter,
  instruction: string,
  observerOrOptions?: RunObserver | RunDemoOptions,
): Promise<DemoResult> {
  const options = normalizeOptions(observerOrOptions);
  let run = createRun(instruction);
  const events: AgentEvent[] = [];
  let env: RunEnvironment | undefined;
  await notifyRun(options.observer, run);
  try {
    run = await transitionAndNotify(options.observer, run, "PREFLIGHT");
    env = options.createEnvironment ? await options.createEnvironment(run) : fallbackEnvironment();
    await emit(run, events, options.observer, { type: "agent.plan", message: `Execution root: ${env.worktreeRoot}` });
    const input = buildInput(run.id, instruction, env);
    const gateState = await options.beforeAgentPrepare?.({
      run,
      input,
      emit: (event) => emit(run, events, options.observer, event),
    });
    if (gateState) {
      run = await transitionAndNotify(options.observer, run, gateState);
      return { runId: run.id, events, finalState: run.state };
    }
    await agent.prepare(input);
    run = await transitionAndNotify(options.observer, run, "RUNNING");
    let sawAgentError = false;
    for await (const event of agent.start(input)) {
      events.push(event);
      if (event.type === "agent.error") sawAgentError = true;
      await notifyEvent(options.observer, run, event);
    }
    run = await transitionAndNotify(options.observer, run, sawAgentError ? "FAILED" : "COMPLETED");
    return { runId: run.id, events, finalState: run.state };
  } catch (error) {
    const event: AgentEvent = { type: "agent.error", message: error instanceof Error ? error.message : String(error) };
    await emit(run, events, options.observer, event);
    run = await transitionAndNotify(options.observer, run, "FAILED");
    return { runId: run.id, events, finalState: run.state };
  } finally {
    await cleanup(run, events, options.observer, env);
  }
}

async function emit(run: RunRecord, events: AgentEvent[], observer: RunObserver | undefined, event: AgentEvent): Promise<void> {
  events.push(event);
  await notifyEvent(observer, run, event);
}

async function cleanup(
  run: RunRecord,
  events: AgentEvent[],
  observer: RunObserver | undefined,
  env: RunEnvironment | undefined,
): Promise<void> {
  if (!env) return;
  try {
    await env.cleanup();
  } catch (error) {
    await emit(run, events, observer, {
      type: "agent.error",
      message: `cleanup failed: ${error instanceof Error ? error.message : String(error)}`,
    });
  }
}

function normalizeOptions(input: RunObserver | RunDemoOptions | undefined): RunDemoOptions {
  if (!input) return {};
  if ("observer" in input || "createEnvironment" in input || "beforeAgentPrepare" in input) return input as RunDemoOptions;
  return { observer: input as RunObserver };
}
