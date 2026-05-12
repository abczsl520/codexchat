import type { RunState } from "./states.js";

export type RunRecord = {
  id: string;
  instruction: string;
  state: RunState;
  createdAt: string;
  updatedAt: string;
};

export function createRun(instruction: string): RunRecord {
  const now = new Date().toISOString();
  return {
    id: `run_${Date.now()}`,
    instruction,
    state: "CREATED",
    createdAt: now,
    updatedAt: now,
  };
}

export function transitionRun(run: RunRecord, state: RunState): RunRecord {
  return { ...run, state, updatedAt: new Date().toISOString() };
}
