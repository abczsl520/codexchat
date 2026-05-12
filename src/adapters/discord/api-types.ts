export type DiscordApiChannel = { id: string; type: number; name?: string };

export type DiscordApiThread = DiscordApiChannel & { parent_id?: string | null; thread_metadata?: { archived?: boolean } };

export type DiscordActiveThreadsResponse = {
  threads: DiscordApiThread[];
};

export type DiscordApiMessage = {
  id: string;
  content: string;
  channel_id: string;
  guild_id?: string;
  timestamp?: string;
  author: { id: string; bot?: boolean; username?: string };
};

export class DiscordRateLimitError extends Error {
  constructor(readonly retryAfterMs: number, message: string) {
    super(message);
  }
}

export class DiscordTransientNetworkError extends Error {
  constructor(readonly retryAfterMs: number, message: string) {
    super(message);
  }
}
