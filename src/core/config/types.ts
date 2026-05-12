export type CodexChatConfig = {
  app: {
    name: string;
    adminPort: number;
    adminBind: string;
  };
  paths: {
    dataDir: string;
    logDir: string;
    configFile: string;
  };
  policy: {
    defaultRisk: "deny" | "allow";
    maxConcurrentRuns: number;
    runTimeoutSeconds: number;
    outputLimitBytes: number;
    requireApprovalRiskAtLeast: string;
    autoPush: boolean;
    autoMerge: boolean;
    autoPR: boolean;
    deniedPaths: string[];
  };
  discord: {
    enabled: boolean;
    tokenRef: string;
    clientId: string;
    guildId: string;
    allowedGuilds: string[];
    allowedChannels: string[];
    allowedUsers: string[];
    textFallback: {
      enabled: boolean;
      pollIntervalMs: number;
      initialLookbackMs: number;
      maxSeenMessages: number;
    };
  };
  codex: {
    command: string;
    model: string;
    sandbox: string;
  };
};

export type LoadedConfig = {
  config: CodexChatConfig;
  source: string;
};
