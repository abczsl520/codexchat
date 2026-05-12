function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
export class MockAgentAdapter {
    name = "mock-agent";
    async health() {
        return { ok: true, name: this.name, detail: "Mock adapter ready" };
    }
    async prepare(_input) {
        return;
    }
    async *start(input) {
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
    async cancel(_runId) {
        return true;
    }
}
