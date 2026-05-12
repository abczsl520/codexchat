export function createRun(instruction) {
    const now = new Date().toISOString();
    return {
        id: `run_${Date.now()}`,
        instruction,
        state: "CREATED",
        createdAt: now,
        updatedAt: now,
    };
}
export function transitionRun(run, state) {
    return { ...run, state, updatedAt: new Date().toISOString() };
}
