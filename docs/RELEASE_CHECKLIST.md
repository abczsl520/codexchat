# Release Checklist

This checklist is for the macOS-first Foundation release. It is intentionally conservative: CodexChat controls a local coding agent from Discord, so security and rollback matter more than speed.

## 0. Release scope

Foundation release means:

- macOS local service works end-to-end.
- BYO Discord bot is documented.
- Discord slash/text/thread/task/approval paths are tested.
- Admin UI, audit, approvals, run history, and service health are available locally.
- Secrets stay in Keychain, not config.
- Execution is isolated with worktree/snapshot, policy, approvals, timeout, output cap, and cleanup.

Non-goals for Foundation:

- Hosted SaaS runner.
- Multi-tenant operation.
- Public internet Admin UI.
- Automatic push/merge/PR.

## 1. Manual security blockers

Before any public release:

- [ ] Rotate the Discord bot token if it was ever pasted into chat, screenshots, issue trackers, shell history, or logs.
- [ ] Confirm `~/.codexchat/config.yaml` contains only `tokenRef`, never raw tokens.
- [ ] Confirm Admin UI binds to `127.0.0.1`.
- [ ] Confirm `allowedGuilds`, `allowedChannels`, and `allowedUsers` are narrow.
- [ ] Confirm `autoPush`, `autoMerge`, and `autoPR` are disabled.
- [ ] Confirm denied paths include SSH/cloud/browser/system config directories.

## 2. Automated checks

```bash
npx --yes pnpm@9.15.4 install
npx --yes pnpm@9.15.4 typecheck
npx --yes pnpm@9.15.4 lint
npx --yes pnpm@9.15.4 test
npx --yes pnpm@9.15.4 security:scan
npx --yes pnpm@9.15.4 arch:check
npx --yes pnpm@9.15.4 build
npx --yes pnpm@9.15.4 release:check
npx --yes pnpm@9.15.4 pack:check
```

## 3. Discord smoke tests

Networked/real bot checks:

```bash
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-health
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-login-smoke
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-diagnose
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-thread-smoke
```

Automation-only checks:

```bash
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-inbound-smoke
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-slash-smoke
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-poller-smoke
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts discord-approval-smoke
```

## 4. Service checks

```bash
npx --yes pnpm@9.15.4 service:install
npx --yes pnpm@9.15.4 service:status
curl -fsS http://127.0.0.1:4767/api/service/health
curl -fsS http://127.0.0.1:4767/api/config/safe
curl -fsS http://127.0.0.1:4767/api/runs?limit=5
curl -fsS http://127.0.0.1:4767/api/audit?limit=5
```

## 5. Real Codex smoke

```bash
npx --yes pnpm@9.15.4 exec tsx src/cli/index.ts task-smoke --agent codex 'Print exactly CODEXCHAT_RELEASE_SMOKE_OK and do not modify files.'
```

Expected:

- run reaches `COMPLETED`;
- output contains `CODEXCHAT_RELEASE_SMOKE_OK`;
- source repo remains clean;
- Admin `/api/runs/<runId>/events` returns events;
- audit contains lifecycle entries.

## 6. Packaging posture

Current package posture is publishable: `package.json.private=false`.

Before npm publication:

- [ ] Confirm this is an intentional public npm release, not just a local Foundation build.
- [ ] Confirm the package name is available or owned in the target npm registry.
- [ ] Confirm `files`/`.npmignore` exclude runtime DBs, logs, user config, screenshots, and local secrets.
- [ ] Confirm `bin.codexchat` points at built output.
- [ ] Confirm `npm pack --dry-run` contents via `npx --yes pnpm@9.15.4 pack:check`.
- [ ] Confirm package `bin.codexchat` points to built output (`dist/src/cli/index.js`).

## 7. Rollback

- Stop service: `npx --yes pnpm@9.15.4 service:uninstall`
- Reinstall previous checkout: `git checkout <known-good>` then `npx --yes pnpm@9.15.4 service:install`
- If token leaked: reset token in Discord Developer Portal and update Keychain.
- If a run misbehaves: deny/cancel approval/run, inspect audit, delete temporary worktrees/snapshots if needed.
