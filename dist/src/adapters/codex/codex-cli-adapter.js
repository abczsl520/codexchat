import { execFile, spawn } from "node:child_process";
import { redactSecrets } from "../../security/redaction.js";
export class CodexCliAdapter {
    command;
    name = "codex-cli";
    activeRuns = new Map();
    constructor(command = "codex") {
        this.command = command;
    }
    async health() {
        return new Promise((resolve) => {
            execFile("which", [this.command], (error, stdout) => {
                if (error)
                    return resolve({ ok: false, name: this.name, detail: `${this.command} missing` });
                resolve({ ok: true, name: this.name, detail: stdout.trim() });
            });
        });
    }
    async prepare(input) {
        if (!input.instruction.trim())
            throw new Error("instruction is required");
        const health = await this.health();
        if (!health.ok)
            throw new Error(health.detail);
    }
    async *start(input) {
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
    async cancel(runId) {
        const child = this.activeRuns.get(runId);
        if (!child)
            return false;
        child.kill("SIGTERM");
        setTimeout(() => {
            if (!child.killed)
                child.kill("SIGKILL");
        }, 2_000).unref();
        return true;
    }
    async *streamChild(input, child) {
        const queue = [];
        let resolveWake;
        let closed = false;
        let exitCode = null;
        let timedOut = false;
        let outputExceeded = false;
        let outputBytes = 0;
        const wake = () => {
            resolveWake?.();
            resolveWake = undefined;
        };
        const push = (event) => {
            queue.push(event);
            wake();
        };
        const handleChunk = (stream, chunk) => {
            const text = redactSecrets(String(chunk));
            outputBytes += Buffer.byteLength(text);
            if (outputBytes > input.outputLimitBytes) {
                outputExceeded = true;
                push({ type: "agent.error", message: `output limit exceeded (${input.outputLimitBytes} bytes)` });
                child.kill("SIGTERM");
                return;
            }
            for (const event of stream === "stdout" ? this.parseStdout(text) : this.stderrEvents(text))
                push(event);
        };
        const timeout = setTimeout(() => {
            timedOut = true;
            push({ type: "agent.error", message: `run timed out after ${input.timeoutMs}ms` });
            child.kill("SIGTERM");
            setTimeout(() => {
                if (!child.killed)
                    child.kill("SIGKILL");
            }, 2_000).unref();
        }, input.timeoutMs);
        const stdout = child.stdout;
        const stderr = child.stderr;
        if (!stdout || !stderr)
            throw new Error("Codex child stdio was not created");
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
                    yield queue.shift();
                    continue;
                }
                await new Promise((resolve) => {
                    resolveWake = resolve;
                });
            }
            if (timedOut || outputExceeded)
                return;
            if (exitCode === 0)
                yield { type: "agent.done", summary: "Codex CLI completed" };
            else
                yield { type: "agent.error", message: `Codex CLI exited with ${exitCode}` };
        }
        finally {
            clearTimeout(timeout);
            this.activeRuns.delete(input.runId);
            if (!closed)
                child.kill("SIGTERM");
        }
    }
    *parseStdout(chunk) {
        for (const line of chunk.split("\n")) {
            if (!line.trim())
                continue;
            yield { type: "agent.shell.output", stream: "stdout", chunk: redactSecrets(line) };
        }
    }
    *stderrEvents(chunk) {
        for (const line of chunk.split("\n")) {
            if (!line.trim())
                continue;
            yield { type: "agent.shell.output", stream: "stderr", chunk: redactSecrets(line) };
        }
    }
    buildEnv() {
        return { PATH: process.env.PATH ?? "/usr/bin:/bin:/usr/local/bin", HOME: process.env.HOME };
    }
}
