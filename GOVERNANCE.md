# Governance

CodexChat uses maintainer-led governance during the Foundation phase.

The project is local-first and security-sensitive: Discord can trigger local coding-agent execution, so maintainers prioritize safety, auditability, and rollback over feature velocity.

## Decision process

Maintainers may merge routine fixes after the quality gate passes. Significant changes require an ADR under `architecture/decisions/`.

ADR-required changes include:

- AgentAdapter contract changes.
- Policy, sandbox, approval, or audit model changes.
- Config schema or default security posture changes.
- Storage schema or migration changes.
- Discord command/permission model changes.
- Admin UI exposure/binding changes.
- Packaging or npm publication posture changes.

## Release governance

`package.json.private=false` is an explicit maintainer-approved publishable posture. Actual npm publication still requires a passing `docs/RELEASE_CHECKLIST.md` review and package ownership/name availability confirmation.

Public release blockers include:

- known leaked/unrotated Discord bot token;
- raw secrets in config, docs, logs, or package contents;
- Admin UI bound to a public interface by default;
- failing typecheck/lint/test/security/build/release/pack/architecture gates;
- missing rollback notes for service or token changes.

## Security reports

Security issues take priority over feature work. Suspected token leaks, sandbox escapes, arbitrary file reads, command execution bypasses, or audit tampering should be handled privately per `SECURITY.md`.
