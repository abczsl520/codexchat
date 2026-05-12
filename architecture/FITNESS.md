# CodexChat Architecture Fitness Functions

Status: P0 mandatory checks

## Red Lines

These must fail CI / doctor / architecture check:

1. Entry file > 100 lines.
2. Any TypeScript source file > 400 lines.
3. Any HTML file > 200 lines.
4. `src/core/**` imports `src/adapters/**`.
5. One adapter imports another adapter directly.
6. SQLite opened outside `src/adapters/store/**`.
7. Config file read directly outside `src/core/config/**`.
8. Secret-like literal in source/config/docs/tests.
9. Admin server default bind is not `127.0.0.1`.
10. New run/approval state without state transition doc.
11. Shell command execution outside AgentAdapter/Sandbox boundary.
12. Discord token stored in plaintext config.

## Warnings

1. Test coverage < 70%.
2. Module has > 3 public service methods without interface review.
3. Single directory has > 12 source files without README.
4. Any function > 80 lines.
5. Any file changed 5+ times in one task.

## Checks to Implement

- `pnpm arch:check`
- `pnpm security:scan`
- `pnpm test`
- `pnpm typecheck`
- `pnpm lint`
- `codexchat doctor --architecture`

## Exemptions

Exemptions must be documented in `architecture/decisions/ADR-xxx-*` with:

- reason
- owner
- expiration date
- mitigation
