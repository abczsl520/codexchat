import type { DiscordApiChannel } from "./api-types.js";

const THREAD_TYPES = new Set([10, 11, 12]);

type DiscordFetch = <T>(path: string, init?: RequestInit) => Promise<T>;

type DiscordChannelWithParent = DiscordApiChannel & { parent_id?: string | null; name?: string };

export type DiscordTaskThread = {
  threadId: string;
  parentChannelId?: string;
  created: boolean;
  url?: string;
};

export async function ensureTaskThread(input: {
  fetch: DiscordFetch;
  guildId?: string;
  channelId: string;
  instruction: string;
}): Promise<DiscordTaskThread> {
  const channel = await input.fetch<DiscordChannelWithParent>(`/channels/${input.channelId}`);
  if (THREAD_TYPES.has(channel.type)) {
    return {
      threadId: channel.id,
      parentChannelId: channel.parent_id ?? undefined,
      created: false,
      url: threadUrl(input.guildId, channel.id),
    };
  }
  const thread = await input.fetch<DiscordChannelWithParent>(`/channels/${input.channelId}/threads`, {
    method: "POST",
    body: JSON.stringify({
      name: threadName(input.instruction),
      type: 11,
      auto_archive_duration: 1440,
    }),
  });
  return {
    threadId: thread.id,
    parentChannelId: input.channelId,
    created: true,
    url: threadUrl(input.guildId, thread.id),
  };
}

export function isThreadChannelType(type: number): boolean {
  return THREAD_TYPES.has(type);
}

export function threadUrl(guildId: string | undefined, threadId: string | undefined): string | undefined {
  if (!guildId || !threadId) return undefined;
  return `https://discord.com/channels/${guildId}/${threadId}`;
}

function threadName(instruction: string): string {
  const compact = instruction.replace(/\s+/g, " ").trim().slice(0, 72) || "CodexChat task";
  return `codex · ${compact}`.slice(0, 90);
}
