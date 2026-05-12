export function shouldAdvanceGatewayCursor(message) {
    return Boolean(message.content);
}
export function nextSnowflakeCursor(current, candidate) {
    if (!current || isNewerSnowflake(candidate, current))
        return candidate;
    return current;
}
export function isNewerSnowflake(a, b) {
    try {
        return BigInt(a) > BigInt(b);
    }
    catch {
        return a > b;
    }
}
