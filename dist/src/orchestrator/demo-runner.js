import { createRun, transitionRun } from "../core/session/run.js";
function fallbackEnvironment() {
    return {
        projectRoot: process.cwd(),
        worktreeRoot: process.cwd(),
        allowedPaths: [process.cwd()],
        timeoutMs: 30_000,
        outputLimitBytes: 1_000_000,
        cleanup: async () => undefined,
    };
}
function buildInput(runId, instruction, env) {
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
async function notifyRun(observer, run) {
    await observer?.onRunUpdate?.(run);
}
async function notifyEvent(observer, run, event) {
    await observer?.onEvent?.(run, event);
}
async function transitionAndNotify(observer, run, state) {
    const next = transitionRun(run, state);
    await notifyRun(observer, next);
    return next;
}
export async function runDemo(agent, instruction, observerOrOptions) {
    const options = normalizeOptions(observerOrOptions);
    let run = createRun(instruction);
    const events = [];
    let env;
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
            if (event.type === "agent.error")
                sawAgentError = true;
            await notifyEvent(options.observer, run, event);
        }
        run = await transitionAndNotify(options.observer, run, sawAgentError ? "FAILED" : "COMPLETED");
        return { runId: run.id, events, finalState: run.state };
    }
    catch (error) {
        const event = { type: "agent.error", message: error instanceof Error ? error.message : String(error) };
        await emit(run, events, options.observer, event);
        run = await transitionAndNotify(options.observer, run, "FAILED");
        return { runId: run.id, events, finalState: run.state };
    }
    finally {
        await cleanup(run, events, options.observer, env);
    }
}
async function emit(run, events, observer, event) {
    events.push(event);
    await notifyEvent(observer, run, event);
}
async function cleanup(run, events, observer, env) {
    if (!env)
        return;
    try {
        await env.cleanup();
    }
    catch (error) {
        await emit(run, events, observer, {
            type: "agent.error",
            message: `cleanup failed: ${error instanceof Error ? error.message : String(error)}`,
        });
    }
}
function normalizeOptions(input) {
    if (!input)
        return {};
    if ("observer" in input || "createEnvironment" in input || "beforeAgentPrepare" in input)
        return input;
    return { observer: input };
}
