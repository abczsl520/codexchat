export type DiscordGatewayConfig = {
  token: string;
  clientId: string;
  guildId?: string;
  allowedUsers?: string[];
  allowedChannels?: string[];
  textFallback?: {
    enabled: boolean;
    pollIntervalMs: number;
    initialLookbackMs: number;
    maxSeenMessages: number;
  };
};

export type DiscordTaskInput = {
  instruction: string;
  userId: string;
  channelId: string;
  guildId?: string;
  parentChannelId?: string;
  threadId?: string;
};

export type DiscordApprovalInput = {
  approvalId: string;
  decision?: "approve" | "deny";
  userId: string;
  channelId: string;
  guildId?: string;
};

export type DiscordAdapterOptions = {
  onTask?: (input: DiscordTaskInput) => Promise<string>;
  onApprovals?: (input: DiscordApprovalInput) => Promise<string>;
  onApprovalDecision?: (input: DiscordApprovalInput & { decision: "approve" | "deny" }) => Promise<string>;
};

export type DiscordCommand = {
  name: string;
  description: string;
};

export type DiscordAdapterHealth = {
  ok: boolean;
  detail: string;
};
