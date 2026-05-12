#!/usr/bin/env node
import { Command } from "commander";
import { CodexCliAdapter } from "../adapters/codex/codex-cli-adapter.js";
import { MockAgentAdapter } from "../adapters/codex/mock-agent-adapter.js";
import { runDiscordApprovalSmoke } from "../adapters/discord/approval-smoke.js";
import { runDiscordConfigDemo } from "../adapters/discord/discord-demo.js";
import { createDiscordAdapter } from "../adapters/discord/factory.js";
import { runDiscordInboundSmoke } from "../adapters/discord/inbound-smoke.js";
import { runDiscordPollerSmoke } from "../adapters/discord/poller-smoke.js";
import { runDiscordSlashSmoke } from "../adapters/discord/slash-smoke.js";
import { decideApproval, listApprovals } from "../approvals/approval-actions.js";
import { createDiscordThreadSmoke, diagnoseDiscordGuild, sendDiscordTestMessage } from "../adapters/discord/guild-diagnostics.js";
import { checkConfiguredGuildAccess } from "../adapters/discord/registration-check.js";
import { startAdminServer } from "../admin/server/admin-server.js";
import { runApprovalDemo } from "../approvals/approval-demo.js";
import { buildKeychainRef, writeSecret } from "../adapters/macos/keychain.js";
import { ensureRuntimeDirs, ensureUserConfig, loadConfig } from "../core/config/loader.js";
import type { CodexChatConfig } from "../core/config/types.js";
import { runPolicyDemo } from "../core/policy/policy-demo.js";
import { runDemo } from "../orchestrator/demo-runner.js";
import { runTask, type AgentAdapterMode } from "../orchestrator/task-handler.js";
import { formatReleaseReadiness, runReleaseReadiness } from "../release/release-readiness.js";
import { runDoctor } from "./doctor.js";

const program = new Command();
program.name("codexchat").description("Local-first Discord gateway for Codex").version("0.0.1-foundation.0");

program
  .command("doctor")
  .description("Check macOS Foundation prerequisites")
  .option("--architecture", "Also run local architecture fitness checks")
  .action((options: { architecture?: boolean }) => {
    for (const check of runDoctor()) {
      console.log(`${check.ok ? "✅" : "❌"} ${check.name}: ${check.detail}`);
    }
    if (options.architecture) console.log("Run architecture fitness with: pnpm arch:check");
  });

program.command("demo").description("Run deterministic mock agent demo").argument("[instruction]", "task", "Improve README safely").action(async (instruction) => {
  const result = await runDemo(new MockAgentAdapter(), instruction);
  console.log(`runId=${result.runId}`);
  for (const event of result.events) console.log(JSON.stringify(event));
  console.log(`finalState=${result.finalState}`);
});

program
  .command("task-smoke")
  .description("Run the same task handler used by Discord without Discord")
  .option("--agent <mode>", "Agent adapter mode: mock|codex", "mock")
  .argument("[instruction]", "task", "Print exactly CODEXCHAT_SMOKE_OK and do not modify files.")
  .action(async (instruction, options: { agent: AgentAdapterMode }) => {
    const { config } = loadConfig();
    console.log(await runTask(config, options.agent, instruction));
  });

program.command("admin").description("Start localhost Admin UI shell").action(() => {
  const { config } = loadConfig();
  ensureRuntimeDirs(config);
  startAdminServer(config);
  console.log(`CodexChat Admin: http://${config.app.adminBind}:${config.app.adminPort}`);
});

program
  .command("start")
  .description("Start Admin UI and Discord gateway when enabled")
  .option("--agent <mode>", "Agent adapter mode: mock|codex", "mock")
  .action(async (options: { agent: AgentAdapterMode }) => {
    const { config } = loadConfig();
    ensureRuntimeDirs(config);
    startAdminServer(config);
    console.log(`CodexChat Admin: http://${config.app.adminBind}:${config.app.adminPort}`);
    if (config.discord.enabled) {
      await createDiscordAdapter(config, {
        onTask: async ({ instruction, userId, channelId, guildId, parentChannelId, threadId }) =>
          runTask(config, options.agent, instruction, {
            subject: { userId, channelId: parentChannelId ?? channelId, guildId },
            discord: { guildId, channelId: parentChannelId ?? channelId, threadId },
          }),
        onApprovals: async () => formatApprovals(config),
        onApprovalDecision: async ({ approvalId, decision, userId }) => {
          const result = decideApproval(config, approvalId, decision, userId);
          if (!result.ok) return `❌ ${result.error ?? "approval action failed"}`;
          const pastTense = decision === "approve" ? "approved" : "denied";
          if (result.resumedRunId) return `✅ approval ${pastTense}: ${approvalId}\nResumed run: ${result.resumedRunId}`;
          return `✅ approval ${pastTense}: ${approvalId}`;
        },
      }).start();
    }
  });

program.command("policy-demo").description("Run PolicyEngine sample decisions").action(() => {
  const { config } = loadConfig();
  console.log(JSON.stringify(runPolicyDemo(config), null, 2));
});

program.command("approval-demo").description("Run approval lifecycle and audit demo").action(() => {
  const { config } = loadConfig();
  ensureRuntimeDirs(config);
  console.log(JSON.stringify(runApprovalDemo(config), null, 2));
});

program.command("codex-health").description("Check Codex CLI adapter health").action(async () => {
  const { config } = loadConfig();
  console.log(JSON.stringify(await new CodexCliAdapter(config.codex.command).health(), null, 2));
});

program.command("discord-health").description("Check Discord adapter config health without login").action(async () => {
  const { config } = loadConfig();
  console.log(JSON.stringify(await runDiscordConfigDemo(config), null, 2));
});

program
  .command("discord-register")
  .description("Register Discord slash commands")
  .option("--global", "Register global commands instead of configured guild commands")
  .action(async (options: { global?: boolean }) => {
    const { config } = loadConfig();
    if (options.global) config.discord.guildId = "";
    if (config.discord.guildId) {
      const access = (await checkConfiguredGuildAccess(config)) as { hasConfiguredGuild: boolean; configuredGuildId: string };
      if (!access.hasConfiguredGuild) {
        throw new Error(`Bot is not in configured guild ${access.configuredGuildId}; run discord-guilds for details`);
      }
    }
    console.log(await createDiscordAdapter(config).registerCommands());
  });

program.command("discord-guilds").description("List guilds the configured bot can access").action(async () => {
  const { config } = loadConfig();
  console.log(JSON.stringify(await checkConfiguredGuildAccess(config), null, 2));
});

program.command("discord-diagnose").description("Inspect configured guild channels and slash commands").action(async () => {
  const { config } = loadConfig();
  console.log(JSON.stringify(await diagnoseDiscordGuild(config), null, 2));
});

program
  .command("discord-send-test")
  .description("Send a test message to the configured Discord guild")
  .option("--channel <id>", "Target channel id")
  .option("--message <text>", "Test message", "CodexChat gateway test: bot can send messages in this server.")
  .action(async (options: { channel?: string; message: string }) => {
    const { config } = loadConfig();
    console.log(JSON.stringify(await sendDiscordTestMessage(config, options.message, options.channel), null, 2));
  });

program.command("discord-login-smoke").description("Login to Discord, wait for ready, then disconnect").action(async () => {
  const { config } = loadConfig();
  const tag = await createDiscordAdapter(config).loginSmoke();
  console.log(`Discord login smoke passed as ${tag}`);
});

program
  .command("discord-thread-smoke")
  .description("Create a Discord task thread and post a smoke message")
  .option("--channel <id>", "Parent channel id")
  .action(async (options: { channel?: string }) => {
    const { config } = loadConfig();
    console.log(JSON.stringify(await createDiscordThreadSmoke(config, options.channel), null, 2));
  });

program
  .command("discord-approval-smoke")
  .description("Create approval samples, deny/approve them, verify resumed Codex output, and post a Discord summary")
  .option("--channel <id>", "Target channel id for the summary")
  .action(async (options: { channel?: string }) => {
    const { config } = loadConfig();
    console.log(JSON.stringify(await runDiscordApprovalSmoke(config, options.channel), null, 2));
  });

program.command("discord-inbound-smoke").description("Simulate inbound Discord text commands without a human tester").action(async () => {
  console.log(JSON.stringify(await runDiscordInboundSmoke(), null, 2));
});

program.command("discord-slash-smoke").description("Simulate Discord slash interactions without a human tester").action(async () => {
  console.log(JSON.stringify(await runDiscordSlashSmoke(), null, 2));
});

program.command("discord-poller-smoke").description("Simulate REST text fallback polling without Discord network calls").action(async () => {
  console.log(JSON.stringify(await runDiscordPollerSmoke(), null, 2));
});

program.command("discord-start").description("Start the Discord gateway process").action(async () => {
  const { config } = loadConfig();
  await createDiscordAdapter(config).start();
});

program.command("release-readiness").description("Run release readiness checks for docs, config, scripts, and secret hygiene").action(() => {
  const result = runReleaseReadiness();
  console.log(formatReleaseReadiness(result));
  if (!result.ok) process.exit(1);
});

program.command("secret-set").description("Store a secret in macOS Keychain from stdin").argument("<account>").action(async (account) => {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
  const value = Buffer.concat(chunks).toString("utf8").trim();
  if (!value) throw new Error("secret value is required on stdin");
  writeSecret(buildKeychainRef(account), value);
  console.log(`Stored secret ref ${account} in macOS Keychain`);
});

program.command("init").description("Create local config placeholder").action(() => {
  const target = ensureUserConfig();
  const { config, source } = loadConfig(target);
  ensureRuntimeDirs(config);
  console.log(`User config ready: ${source}`);
  console.log("Store Discord token with: printf '<token>' | codexchat secret-set codexchat.discord.token");
});

const normalizedArgv = process.argv.filter((arg, index) => index < 2 || arg !== "--");
function formatApprovals(config: CodexChatConfig): string {
  const approvals = listApprovals(config, 10);
  if (approvals.length === 0) return "No approvals.";
  return approvals
    .map((approval) => `${approval.id} [${approval.state}] run=${approval.runId} ${approval.reason}`)
    .join("\n")
    .slice(0, 1900);
}

program.parseAsync(normalizedArgv).catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
