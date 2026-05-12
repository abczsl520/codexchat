# macOS Install

CodexChat is a local-first macOS service: Discord is the control plane, but Codex, config, secrets, logs, policy, and Admin UI stay on this Mac.

## Local setup

```bash
npx --yes pnpm@9.15.4 install
npx --yes pnpm@9.15.4 codexchat init
npx --yes pnpm@9.15.4 codexchat doctor
```

Store the Discord bot token in macOS Keychain, not YAML:

```bash
printf '<discord-bot-token>' | npx --yes pnpm@9.15.4 codexchat secret-set codexchat.discord.token
```

## Smoke tests

```bash
npx --yes pnpm@9.15.4 typecheck
npx --yes pnpm@9.15.4 lint
npx --yes pnpm@9.15.4 test
npx --yes pnpm@9.15.4 security:scan
npx --yes pnpm@9.15.4 arch:check
npx --yes pnpm@9.15.4 build
npx --yes pnpm@9.15.4 release:check
npx --yes pnpm@9.15.4 pack:check
npx --yes pnpm@9.15.4 codexchat doctor --architecture
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-health
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-login-smoke
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-diagnose
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-thread-smoke
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-approval-smoke
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-inbound-smoke
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-slash-smoke
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-poller-smoke
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts task-smoke --agent codex 'Print exactly CODEXCHAT_SMOKE_OK and do not modify files.'
```

## Run manually

```bash
npx --yes pnpm@9.15.4 start -- --agent codex
```

Admin UI/status:

```bash
curl -fsS http://127.0.0.1:4767/api/status
curl -fsS http://127.0.0.1:4767/api/service/health
curl -fsS http://127.0.0.1:4767/api/config/safe
curl -fsS http://127.0.0.1:4767/api/runs?limit=10
curl -fsS http://127.0.0.1:4767/api/audit?limit=10
curl -fsS -X POST http://127.0.0.1:4767/api/tasks/smoke
```

The Admin UI also exposes a **Run service smoke** button. It queues a real Codex smoke run from the running gateway process and refreshes Recent Runs/Audit Log.

## Install as launchd service

```bash
npx --yes pnpm@9.15.4 service:install
npx --yes pnpm@9.15.4 service:status
```

The launchd service is installed as:

- Label: `ai.codexchat.gateway`
- Plist: `~/Library/LaunchAgents/ai.codexchat.gateway.plist`
- Logs: `~/Library/Logs/CodexChat/gateway.out.log` and `gateway.err.log`
- Mode: `start --agent codex`

Uninstall:

```bash
npx --yes pnpm@9.15.4 service:uninstall
```

## Discord command paths

Preferred slash command:

```text
/codexchat status
/codexchat task instruction:<task>
/codexchat approvals
/codexchat approve approval_<id>
/codexchat deny approval_<id>
```

Text fallback for clients that send plain text instead of a real slash interaction:

```text
/codexchat status
/codexchat task Print exactly CODEXCHAT_SMOKE_OK and do not modify files.
/codexchat approvals
/codexchat approve approval_<id>
/codexchat deny approval_<id>
```

Task commands create/reuse Discord threads:

- In a normal text channel, `/codexchat task ...` creates a public task thread.
- Inside an existing thread, `/codexchat task ...` reuses that thread.
- Runs persist `guildId`, `channelId`, and `threadId` so Admin can link back to Discord.

The text fallback is limited by `discord.allowedUsers` and `discord.allowedChannels`, polls allowed channels plus active threads whose parent channel is allowed, uses incremental `after` reads, and backs off on Discord `429 retry_after`.

Configure it in `~/.codexchat/config.yaml`:

```yaml
discord:
  textFallback:
    enabled: true
    pollIntervalMs: 10000
    initialLookbackMs: 2000
    maxSeenMessages: 1000
```

Transient Discord REST network errors such as `ECONNRESET` are retried with a concise warning instead of noisy stack traces.
