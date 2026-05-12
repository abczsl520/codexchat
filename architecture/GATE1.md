# CodexChat Gate 1 Architecture — macOS Foundation Release

Date: 2026-05-11
Status: Proposed / Ready for implementation
Working name: **CodexChat**
Tagline: Local-first Discord gateway for Codex.

## 1. Goal

CodexChat is an open-source, local-first macOS gateway that lets people use Codex from Discord without sending code or secrets to a hosted SaaS.

Foundation Release is **not MVP**. It must provide a strong long-term base:

- macOS-first, tested locally on this machine.
- BYO Discord Bot token.
- Local Gateway long-running on macOS.
- Codex CLI adapter through a generic AgentAdapter contract.
- Admin UI from day one.
- Policy / sandbox / approval / audit from day one.
- SQLite + config migrations from day one.
- Open-source governance files from day one.

## 2. P0 Platform Scope

### Tier 1

- macOS 14+ / 15+ on Apple Silicon.
- zsh shell.
- Node.js 22+.
- pnpm workspace.
- SQLite local file.
- launchd service for long-running gateway.

### Tier 2 Later

- Linux systemd.
- Windows through WSL2.

### Explicitly out of P0

- Native Windows service.
- Hosted relay.
- Plugin marketplace.
- Multiple real agent implementations.
- Multi-repo advanced workflows.

## 3. Directory Structure

```txt
codexchat/
  README.md
  LICENSE
  SECURITY.md
  CONTRIBUTING.md
  GOVERNANCE.md
  CODE_OF_CONDUCT.md
  package.json
  pnpm-workspace.yaml
  tsconfig.json
  config/
    default.yaml
    schema.json
  architecture/
    GATE1.md
    FITNESS.md
    decisions/
      ADR-001-macos-first.md
      ADR-002-agent-adapter.md
      ADR-003-admin-ui-in-p0.md
  docs/
    THREAT_MODEL.md
    SECURITY_ARCHITECTURE.md
    MACOS_INSTALL.md
    DISCORD_BOT_SETUP.md
    CODEX_ADAPTER.md
    CONFIGURATION.md
  scripts/
    install-launchd.sh
    uninstall-launchd.sh
    doctor-macos.sh
  src/
    cli/                 # init/start/stop/doctor/demo/config
    core/
      agent/             # AgentAdapter contract + event types
      policy/            # PolicyEngine contract + risk model
      session/           # Session/run/approval state machines
      config/            # Config schema loading + migration
      events/            # Internal event bus types
    adapters/
      discord/           # Discord Gateway/slash/thread/button adapter
      codex/             # CodexCliAdapter
      store/             # SQLite store + migrations
      git/               # git worktree/branch/diff/PR integration
      macos/             # launchd/keychain/macOS helpers
      sandbox/           # macOS sandbox-exec + resource limits
    orchestrator/        # Discord event → policy → agent → workspace → response
    admin/
      server/            # localhost Admin API
      public/            # Vite/static Admin UI
    security/            # secret redaction, keychain, prompt boundary
    workspace/           # worktree manager and file operations
    approvals/           # approval lifecycle and renderers
    audit/               # append-only audit log
    utils/
  tests/
    unit/
    integration/
    fixtures/
```

Rules:

- Entry files <= 100 lines.
- Source files <= 400 lines.
- HTML skeletons <= 200 lines.
- Core layer imports no adapter.
- Adapters do not import each other.
- Orchestrator is the only composition layer.

## 4. Core Patterns

### Dependency Management

Manual constructor injection.

Reason: TypeScript strict mode + explicit interfaces gives clarity without adding framework magic. Good for AI-assisted edits and tests.

### State Management

Finite State Machine.

Run states:

```txt
CREATED
PENDING
PREFLIGHT
AWAITING_APPROVAL
QUEUED
STARTING
RUNNING
AWAITING_RUNTIME_APPROVAL
TESTING
RESULT_READY
PR_CREATED
COMPLETED
FAILED
CANCELLED
EXPIRED
```

Approval states:

```txt
REQUESTED
NOTIFIED
APPROVED
DENIED
EXPIRED
SUPERSEDED
APPLIED
```

These are not over-design; they are audit/recovery/UI semantics.

### Data Storage

SQLite + migration framework.

P0 tables:

- `schema_migrations`
- `config_profiles`
- `projects`
- `discord_bindings`
- `sessions`
- `runs`
- `run_events`
- `approvals`
- `audit_logs`
- `artifacts`
- `secrets_refs`

### Inter-module Communication

Typed event bus inside core/orchestrator.

Events include:

- `discord.message.received`
- `session.created`
- `run.started`
- `agent.event`
- `policy.approval.required`
- `approval.decided`
- `audit.appended`

## 5. Module Dependency Map

```txt
cli ───────────────┐
admin/server ─────┤
adapters/discord ─┤
                  ▼
            orchestrator
                  │
                  ├── core/session
                  ├── core/policy
                  ├── core/agent
                  ├── core/config
                  ├── workspace
                  ├── approvals
                  ├── audit
                  │
                  ├── adapters/codex
                  ├── adapters/store
                  ├── adapters/git
                  ├── adapters/macos
                  └── adapters/sandbox

security is imported by orchestrator/adapters/admin where needed.
```

Dependency rules:

- `core/*` has no dependency on `adapters/*`.
- `adapters/*` may depend on core interfaces and utils only.
- `orchestrator/*` may depend on all modules.
- `admin/public` talks to `admin/server` only.
- No module reads config files directly except `core/config`.
- No module opens SQLite directly except `adapters/store`.

## 6. AgentAdapter Contract

P0 implements one real adapter: `CodexCliAdapter`.

But the interface is P0 because it is a high-compounding boundary.

Required lifecycle:

```txt
prepare(input) -> preflight result
start(input) -> async event stream
cancel(runId) -> cancellation result
resume(runId) -> recovered event stream | unsupported
health() -> adapter status
```

Required input:

- `runId`
- `projectRoot`
- `worktreeRoot`
- `instruction`
- `contextMessages`
- `model`
- `timeoutMs`
- `envPolicy`
- `allowedPaths`
- `approvalMode`

Required output events:

- `agent.plan`
- `agent.shell.requested`
- `agent.shell.output`
- `agent.file.changed`
- `agent.diff.ready`
- `agent.test.requested`
- `agent.approval.required`
- `agent.error`
- `agent.done`

## 7. macOS Security Plan

P0 must include real macOS safety, not just best-effort policy.

### Secrets

- Store Discord token / GitHub token references in macOS Keychain.
- Config files store references only.
- Redact secrets in stdout/stderr/audit/Discord/Admin UI.

### Process isolation

- Each run uses a git worktree under CodexChat data root.
- Agent process runs with:
  - controlled `cwd`
  - sanitized env
  - minimal PATH
  - timeout
  - output size cap
  - child process cleanup
- Prefer macOS `sandbox-exec` profile if available.
- If sandbox-exec is unavailable/deprecated, fall back to documented constrained mode and mark warning in `doctor`.

### Network

- Default network policy: deny for arbitrary shell commands.
- Allow Codex network as required by Codex CLI.
- Future: per-command/network allowlist.

### Filesystem

- Read/write limited to worktree + CodexChat data dir.
- Deny sensitive paths:
  - `~/.ssh`
  - `~/.aws`
  - `~/.gnupg`
  - `~/.docker`
  - `~/.kube`
  - browser profiles
  - `/etc`

## 8. Admin UI P0 Scope

Admin UI is part of the Foundation Release, not a later extra.

P0 pages:

1. Setup wizard.
2. Status dashboard.
3. Project/repo binding.
4. Discord binding.
5. Policy viewer/editor.
6. Approval queue.
7. Runs/session viewer.
8. Audit log viewer.
9. Doctor results.

Security:

- Bind `127.0.0.1` only.
- Random local admin token generated on first setup.
- No secrets displayed after save.
- Mutation endpoints require auth.

## 9. macOS Long-running Plan

P0 must be testable on this Mac.

Commands:

```bash
pnpm codexchat init
pnpm codexchat doctor
pnpm codexchat demo
pnpm codexchat start
pnpm codexchat service install
pnpm codexchat service status
pnpm codexchat service uninstall
```

launchd:

- Label: `ai.codexchat.gateway`
- Logs: `~/Library/Logs/CodexChat/`
- Data: `~/Library/Application Support/CodexChat/`
- Config: `~/.codexchat/config.yaml`

## 10. Discord P0 Scope

P0 uses BYO Bot.

Required Discord capabilities:

- Gateway connection.
- Slash commands.
- Thread creation/binding.
- Button interactions.
- Message splitting for >2000 chars.
- Rate limit handling.
- Reconnect/resume.

Commands:

- `/dex task`
- `/dex status`
- `/dex stop`
- `/dex retry`
- `/dex approve`
- `/dex config`

## 11. Fitness Functions

Red lines:

- Entry file >100 lines fails.
- Any source file >400 lines fails.
- Core imports adapters fails.
- Adapter imports another adapter fails.
- Config hardcoded outside `config` module fails.
- SQLite access outside `adapters/store` fails.
- Secret-like strings committed in config/docs/tests fails.
- Admin server binding `0.0.0.0` by default fails.

Warnings:

- Test coverage <70%.
- More than 3 public methods per service without interface review.
- New run state without transition doc.

## 12. External Landscape Notes

Search found existing related projects:

- `chadingTV/codex-discord`: local Codex control from Discord.
- `pwrdrvr/openclaw-codex-app-server`: OpenClaw plugin for Codex App Server via Telegram/Discord.
- `tszaks/codex-discord-bridge`: Discord-to-Codex PR workflows.
- `openab`: Telegram/Discord thin wrapper.

CodexChat differentiation:

- macOS-first install/test/service polish.
- Foundation Release, not thin wrapper.
- Admin UI from day one.
- Policy/sandbox/audit from day one.
- AgentAdapter contract from day one.
- Open-source governance and threat model from day one.

## 13. Gate 1 Decision

Approved implementation direction:

- Build Mac version first.
- Keep project working name `CodexChat` unless renamed before publish.
- Do not build Relay in P0.
- Do not build multi-repo advanced workflow in P0.
- Do build Admin UI, AgentAdapter, PolicyEngine, sandbox, migrations, audit, launchd in P0.

Next step after Gate 1:

1. Write governance/security docs.
2. Create package/TypeScript/pnpm skeleton.
3. Implement config schema + migration shell.
4. Implement CLI `demo` before real Discord.
5. Implement local Admin UI shell.
