import { DiscordRateLimitError, DiscordTransientNetworkError } from "./api-types.js";
export class DiscordRestClient {
    token;
    retryDelayMs;
    constructor(token, retryDelayMs) {
        this.token = token;
        this.retryDelayMs = retryDelayMs;
    }
    async fetch(path, init = {}) {
        let response;
        try {
            response = await fetch(`https://discord.com/api/v10${path}`, {
                ...init,
                headers: { authorization: `Bot ${this.token}`, "content-type": "application/json", ...(init.headers ?? {}) },
            });
        }
        catch (error) {
            const cause = error instanceof Error && "cause" in error ? error.cause : undefined;
            const code = cause?.code ?? (error instanceof Error ? error.name : "unknown");
            throw new DiscordTransientNetworkError(this.retryDelayMs(), `CodexChat Discord API transient network error (${code}) for ${path}`);
        }
        if (!response.ok) {
            const text = await response.text();
            if (response.status === 429)
                throw new DiscordRateLimitError(retryAfterMs(text), `Discord API ${path} rate limited: ${text}`);
            throw new Error(`Discord API ${path} failed: ${response.status} ${text}`);
        }
        return (await response.json());
    }
}
function retryAfterMs(text) {
    try {
        const body = JSON.parse(text);
        if (typeof body.retry_after === "number")
            return Math.ceil(body.retry_after * 1000);
    }
    catch {
        // keep default retry window
    }
    return 10_000;
}
