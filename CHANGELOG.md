# Changelog

## 0.0.1-foundation.0 - Foundation Release Candidate

This is the macOS-first Foundation release candidate for CodexChat.

### Added

- Local-first Discord gateway for Codex with a `codexchat` CLI.
- macOS Keychain-backed Discord token storage via `secret-set`.
- launchd service scripts: `service:install`, `service:status`, and `service:uninstall`.
- Discord slash commands and plain-text fallback for:
  - `status`
  - `task`
  - `approvals`
  - `approve`
  - `deny`
- Discord task thread creation/reuse and Admin links back to task threads.
- REST text fallback polling for allowed channels plus active threads whose parent channel is allowed.
- Local Admin UI with service health, safe config, approvals, Recent Runs, run events, Discord thread links, Audit Log, and service smoke.
- SQLite-backed run history, events, approvals, and audit records.
- Policy/approval gate before agent execution.
- Isolated worktree/snapshot execution environment for each run.
- Codex adapter timeout, output cap, cleanup, and workspace-write sandbox flags.
- Release readiness tooling:
  - `release:check`
  - `release-readiness`
  - `pack:check`
- Automation-only smoke tests:
  - `discord-inbound-smoke`
  - `discord-slash-smoke`
  - `discord-poller-smoke`
  - `discord-approval-smoke`
- Networked Discord smoke tests:
  - `discord-health`
  - `discord-login-smoke`
  - `discord-diagnose`
  - `discord-thread-smoke`

### Security posture

- Secrets are referenced by `tokenRef` and stored in macOS Keychain.
- Admin UI binds to `127.0.0.1` by default.
- Default policy posture denies unknown commands.
- Risky commands create approvals instead of executing directly.
- `autoPush`, `autoMerge`, and `autoPR` are disabled by default.
- High-risk local paths such as SSH/cloud/browser/system config are denied by default.
- Security and release checks scan committed files for obvious token/key/private-key patterns.

### Release notes

- `package.json.private=false` after maintainer approval, so the package is in publishable posture.
- Before an actual `npm publish`, confirm package ownership/name availability in the target npm registry.
- Rotate the Discord bot token before public release if it was ever posted in chat, screenshots, issues, shell history, or logs.
- Foundation release is not a SaaS runner, not multi-tenant, and not a public-internet Admin UI.

### Verified gates

- `typecheck`
- `lint`
- `test`
- `security:scan`
- `build`
- `release:check`
- `pack:check`
- `arch:check`
