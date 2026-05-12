# Security Architecture

CodexChat security is layered:

1. Discord allowlist.
2. Project/repo allowlist.
3. PolicyEngine risk scoring.
4. Approval gates.
5. Isolated worktree/snapshot execution.
6. Codex CLI sandbox flags.
7. Timeout, output cap, child cleanup, and cancel hooks.
8. Secret redaction.
9. Append-only audit.

## Current implementation status

- Tasks execute in an isolated git worktree or copied project snapshot under `~/Library/Application Support/CodexChat/worktrees/<runId>/repo`.
- The Codex CLI is invoked with `--sandbox workspace-write --cd <worktreeRoot>`.
- Runs enforce `policy.runTimeoutSeconds`, `policy.outputLimitBytes`, SIGTERM/SIGKILL cleanup, and worktree cleanup.
- Policy evaluation runs before agent prepare/start; high-risk tasks enter `AWAITING_APPROVAL` instead of executing.
- Admin and Discord approval decisions are audited. Deny cancels the source run; approve resumes as a new run with policy bypass audit.
- Discord task threads bind conversation context to run records via guild/channel/thread ids; thread links are exposed in Admin but execution remains local.
- Discord bot token stays in macOS Keychain. Admin `/api/config/safe` redacts secret-bearing values.

## Fail-closed principle

P0 must fail closed: unknown users, channels, repos, paths, and commands are denied by default. Current Foundation behavior enforces user/channel allowlists and policy approval gates; more granular command/network allowlists can be added as stricter policies without changing the run lifecycle.
