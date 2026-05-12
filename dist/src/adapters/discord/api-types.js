export class DiscordRateLimitError extends Error {
    retryAfterMs;
    constructor(retryAfterMs, message) {
        super(message);
        this.retryAfterMs = retryAfterMs;
    }
}
export class DiscordTransientNetworkError extends Error {
    retryAfterMs;
    constructor(retryAfterMs, message) {
        super(message);
        this.retryAfterMs = retryAfterMs;
    }
}
