# Security Policy

CodexChat is local-first and security-sensitive: Discord commands can trigger a local coding agent with access to repositories, local shell execution, logs, approvals, and audit history.

## Supported versions

The Foundation release candidate is pre-public. Treat all security reports as high priority until a stable public support policy is published.

## Report a vulnerability

Until public release, report privately to the maintainer. Do **not** file public issues for suspected:

- Discord bot token leaks;
- sandbox escapes;
- arbitrary file reads;
- command execution bypasses;
- approval bypasses;
- audit tampering;
- Admin UI exposure outside localhost;
- package contents containing secrets or local runtime state.

## P0 security commitments

- Secrets are never stored in plaintext config.
- Discord tokens are stored in macOS Keychain and referenced by `tokenRef`.
- Admin UI binds to `127.0.0.1` by default.
- Policy defaults to deny unknown commands.
- Risky actions require approval.
- Run execution uses isolated worktree/snapshot environments.
- Codex runs with workspace-write sandbox flags, timeout, output cap, and cleanup.
- Audit log records lifecycle and approval decisions.
- Release checks scan committed files and package contents for obvious secret patterns.

## Token rotation

Rotate the Discord bot token before public release if it was ever pasted into chat, screenshots, issues, shell history, or logs.

High-level flow:

1. Reset token in Discord Developer Portal.
2. Store the new token in Keychain with `codexchat secret-set codexchat.discord.token`.
3. Restart the launchd service.
4. Run `discord-login-smoke`, `security:scan`, `release:check`, and `pack:check`.

Do not commit new or old tokens.
