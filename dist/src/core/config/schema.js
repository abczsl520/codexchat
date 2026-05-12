import { z } from "zod";
export const codexchatConfigSchema = z.object({
    app: z.object({
        name: z.string().min(1),
        adminPort: z.number().int().positive(),
        adminBind: z.string().min(1),
    }),
    paths: z.object({
        dataDir: z.string().min(1),
        logDir: z.string().min(1),
        configFile: z.string().min(1),
    }),
    policy: z.object({
        defaultRisk: z.enum(["deny", "allow"]),
        maxConcurrentRuns: z.number().int().positive(),
        runTimeoutSeconds: z.number().int().positive(),
        outputLimitBytes: z.number().int().min(16_384).max(50_000_000).default(1_000_000),
        requireApprovalRiskAtLeast: z.string().min(2),
        autoPush: z.boolean(),
        autoMerge: z.boolean(),
        autoPR: z.boolean(),
        deniedPaths: z.array(z.string()),
    }),
    discord: z.object({
        enabled: z.boolean(),
        tokenRef: z.string().min(1),
        clientId: z.string(),
        guildId: z.string(),
        allowedGuilds: z.array(z.string()),
        allowedChannels: z.array(z.string()),
        allowedUsers: z.array(z.string()),
        textFallback: z
            .object({
            enabled: z.boolean().default(true),
            pollIntervalMs: z.number().int().min(1_000).max(300_000).default(10_000),
            initialLookbackMs: z.number().int().min(0).max(300_000).default(2_000),
            maxSeenMessages: z.number().int().min(100).max(50_000).default(1_000),
        })
            .default({}),
    }),
    codex: z.object({
        command: z.string().min(1),
        model: z.string(),
        sandbox: z.string().min(1),
    }),
});
