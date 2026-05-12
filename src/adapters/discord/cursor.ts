export type GatewayCursorCandidate = {
  id: string;
  content?: string | null;
};

export function shouldAdvanceGatewayCursor(message: GatewayCursorCandidate): boolean {
  return Boolean(message.content);
}

export function nextSnowflakeCursor(current: string | undefined, candidate: string): string {
  if (!current || isNewerSnowflake(candidate, current)) return candidate;
  return current;
}

export function isNewerSnowflake(a: string, b: string): boolean {
  try {
    return BigInt(a) > BigInt(b);
  } catch {
    return a > b;
  }
}
