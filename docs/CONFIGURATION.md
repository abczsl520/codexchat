# Configuration

CodexChat config lives at `~/.codexchat/config.yaml`. Repository defaults live in `config/default.yaml`, and a safe starter template is available at `config/example.yaml`.

Secrets are stored by reference, not plaintext. Do **not** paste a Discord bot token into YAML.

## Create user config

```bash
npx --yes pnpm@9.15.4 codexchat init
cp config/example.yaml ~/.codexchat/config.yaml
```

Store the Discord token in macOS Keychain:

```bash
printf '<discord-bot-token>' | npx --yes pnpm@9.15.4 codexchat secret-set codexchat.discord.token
```

Then edit only non-secret ids in `~/.codexchat/config.yaml`.

## App

```yaml
app:
  name: CodexChat
  adminPort: 4767
  adminBind: 127.0.0.1
```

Keep `adminBind: 127.0.0.1` for local-first operation. Binding Admin UI to a public interface is not a Foundation release goal.

## Paths

```yaml
paths:
  dataDir: "~/Library/Application Support/CodexChat"
  logDir: "~/Library/Logs/CodexChat"
  configFile: "~/.codexchat/config.yaml"
```

The SQLite database, run history, approvals, and audit records live under `dataDir`. Logs go to `logDir` and launchd writes to `~/Library/Logs/CodexChat/`.

## Policy

```yaml
policy:
  defaultRisk: deny
  maxConcurrentRuns: 1
  runTimeoutSeconds: 1800
  outputLimitBytes: 1000000
  requireApprovalRiskAtLeast: R3
  autoPush: false
  autoMerge: false
  autoPR: false
  deniedPaths:
    - ~/.ssh
    - ~/.aws
    - ~/.gnupg
    - ~/.docker
    - ~/.kube
    - ~/Library/Application Support/Google/Chrome
    - ~/Library/Application Support/Firefox
    - /etc
```

Recommended release posture:

- Keep `defaultRisk: deny`.
- Keep `maxConcurrentRuns: 1` until queueing and cancellation UX are mature.
- Keep `autoPush`, `autoMerge`, and `autoPR` disabled.
- Keep browser profile, SSH, cloud, Kubernetes, Docker, and `/etc` paths denied.
- High-risk commands should create approvals instead of executing directly.

## Discord

```yaml
discord:
  enabled: true
  tokenRef: codexchat.discord.token
  clientId: "123456789012345678"
  guildId: "123456789012345678"
  allowedGuilds:
    - "123456789012345678"
  allowedChannels:
    - "123456789012345678"
  allowedUsers:
    - "123456789012345678"
  textFallback:
    enabled: true
    pollIntervalMs: 10000
    initialLookbackMs: 2000
    maxSeenMessages: 1000
```

Use the narrowest allowlists possible:

- `allowedGuilds`: the Discord server(s) this bot may operate in.
- `allowedChannels`: parent text channels where commands are accepted. Active task threads whose parent is allowed are also polled.
- `allowedUsers`: operators allowed to submit text fallback commands.

`tokenRef` is a Keychain account name. The actual token must be stored with `codexchat secret-set`.

### Text fallback

Text fallback exists for clients or users who type `/codexchat ...` as plain text rather than invoking a real slash interaction. It uses Discord REST polling:

- polls allowed parent channels;
- polls active threads whose parent channel is allowed;
- uses `after` cursors for incremental reads;
- converts Discord's newest-first message pages to chronological processing;
- backs off on `429 retry_after`;
- suppresses duplicate/bot/unauthorized messages.

## Codex

```yaml
codex:
  command: codex
  model: ""
  sandbox: macos-constrained
```

`command` may be an absolute path if launchd cannot find `codex` via `PATH`. CodexChat still runs tasks in an isolated worktree/snapshot and passes Codex workspace-write sandbox flags.

## Verify safe config

```bash
curl -fsS http://127.0.0.1:4767/api/config/safe
npx --yes pnpm@9.15.4 security:scan
npx --yes pnpm@9.15.4 release:check
npx --yes pnpm@9.15.4 pack:check
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts release-readiness
```

The safe config endpoint and release readiness check must never expose a raw Discord token.
