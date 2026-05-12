# Discord Bot Setup

CodexChat uses a BYO Discord bot. The bot is only a control plane; Codex execution, policy, approvals, audit, logs, and Admin UI stay on your Mac.

## 1. Create the application

1. Open <https://discord.com/developers/applications>.
2. Create a new application, for example `codexchat`.
3. Copy the **Application ID**. This becomes `discord.clientId`.

## 2. Create/reset the bot token

1. In the application, open **Bot**.
2. Create a bot if needed.
3. Reset/copy the bot token.
4. Store it in macOS Keychain, not YAML:

```bash
printf '<discord-bot-token>' | npx --yes pnpm@9.15.4 codexchat secret-set codexchat.discord.token
```

If the token was ever posted in chat, issue trackers, shell history, screenshots, or logs, reset it in the Developer Portal and update Keychain.

## 3. Bot permissions and intents

Recommended OAuth2 scopes:

- `bot`
- `applications.commands`

Recommended bot permissions for the target channel:

- View Channels
- Send Messages
- Create Public Threads
- Send Messages in Threads
- Read Message History
- Use Slash Commands

Gateway intents:

- Required: Guilds, Guild Messages.
- Message Content intent is optional. CodexChat has REST text fallback for plain text commands when message content is not delivered by Gateway events.

## 4. Invite the bot

Use the OAuth2 URL generator with the scopes and permissions above, then invite the bot to your target guild.

After invite, verify guild visibility:

```bash
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-guilds
```

## 5. Configure CodexChat

Copy `config/example.yaml` to `~/.codexchat/config.yaml`, then fill in ids:

```yaml
discord:
  enabled: true
  tokenRef: codexchat.discord.token
  clientId: "<application-id>"
  guildId: "<target-guild-id>"
  allowedGuilds:
    - "<target-guild-id>"
  allowedChannels:
    - "<parent-text-channel-id>"
  allowedUsers:
    - "<operator-user-id>"
```

Use allowlists. Avoid running a development bot across unrelated servers/channels.

## 6. Register slash commands

For development, register guild commands for fast propagation:

```bash
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-register
```

For global release, register global commands only when you are ready for propagation delay:

```bash
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-register --global
```

## 7. Diagnose and smoke test

```bash
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-health
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-login-smoke
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-diagnose
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-thread-smoke
```

Automation-only smoke tests:

```bash
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-inbound-smoke
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-slash-smoke
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-poller-smoke
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-approval-smoke
```

## 8. Run as launchd service

```bash
npx --yes pnpm@9.15.4 service:install
npx --yes pnpm@9.15.4 service:status
```

Health endpoint:

```bash
curl -fsS http://127.0.0.1:4767/api/service/health
```

## Token rotation checklist

Use this before any public release or after any suspected leak:

1. Reset bot token in Discord Developer Portal.
2. Store new token in Keychain:
   ```bash
   printf '<new-token>' | npx --yes pnpm@9.15.4 codexchat secret-set codexchat.discord.token
   ```
3. Restart service:
   ```bash
   npx --yes pnpm@9.15.4 service:install
   ```
4. Verify:
   ```bash
   npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-login-smoke
   npx --yes pnpm@9.15.4 service:status
   ```
5. Run `security:scan` and `release-readiness`.

Do not commit tokens, screenshots containing tokens, `.env` files, Keychain dumps, or raw launchd logs with secret material.
