# CodexChat Threat Model

## Assets

- Discord bot token
- Codex credentials/session
- GitHub token
- Local repositories
- Local filesystem
- Audit logs

## Primary Threats

1. Discord token leak.
2. Prompt injection from repo/Discord/PR content.
3. Shell command policy bypass.
4. Path traversal or symlink escape.
5. Malicious dependency/supply-chain attack.
6. Admin UI unauthorized access.
7. Audit log tampering.

## P0 Controls

- macOS Keychain references.
- Localhost-only Admin UI.
- Deny-by-default policy.
- Risk-based approval.
- Worktree isolation.
- Sanitized env.
- Append-only audit.
