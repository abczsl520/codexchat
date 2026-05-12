# Contributing

CodexChat is a macOS-first Foundation project. Architecture, safety, tests, docs, and release hygiene are part of the product, not optional extras.

## Before opening a PR

Run the full local gate:

```bash
npx --yes pnpm@9.15.4 install
npx --yes pnpm@9.15.4 typecheck
npx --yes pnpm@9.15.4 lint
npx --yes pnpm@9.15.4 test
npx --yes pnpm@9.15.4 security:scan
npx --yes pnpm@9.15.4 build
npx --yes pnpm@9.15.4 release:check
npx --yes pnpm@9.15.4 pack:check
npx --yes pnpm@9.15.4 arch:check
```

## Architecture rules

- Keep source files under 400 lines.
- Do not introduce direct adapter-to-adapter imports.
- Keep AgentAdapter boundaries explicit.
- Keep Admin UI local-first.
- Update docs for config, state, security, storage, or Discord behavior changes.
- Add or update an ADR under `architecture/decisions/` for significant architecture changes.

## Security rules

- Never commit Discord tokens, API keys, private keys, local config, logs, runtime DBs, or screenshots containing secrets.
- Keep Discord tokens in macOS Keychain and reference them by `tokenRef`.
- Keep Admin UI bound to `127.0.0.1` unless a separate security review approves otherwise.
- Keep `autoPush`, `autoMerge`, and `autoPR` disabled by default.
- High-risk command paths must go through policy and approval gates.

## Testing expectations

Prefer automation over manual Discord testing. Add or update one of the smoke tests when changing command flow:

- `discord-inbound-smoke` for text fallback command handling.
- `discord-slash-smoke` for slash interaction handling.
- `discord-poller-smoke` for REST fallback polling/cursor/thread behavior.
- `discord-approval-smoke` for approval lifecycle behavior.
- `discord-thread-smoke` for real Discord thread permissions.

## Release changes

For release-facing changes, update:

- `README.md`
- `docs/CONFIGURATION.md`
- `docs/DISCORD_BOT_SETUP.md`
- `docs/RELEASE_CHECKLIST.md`
- `CHANGELOG.md`

`package.json.private=false` is intentional for publishable posture. Do not run `npm publish` unless the release checklist, package ownership check, and maintainer approval are complete.
