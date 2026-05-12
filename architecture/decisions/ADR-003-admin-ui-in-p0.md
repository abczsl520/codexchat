# ADR-003: Admin UI is part of P0

Status: Accepted
Date: 2026-05-11

## Context

A local-first gateway with Discord tokens, repo bindings, policy rules, approval queues, runs, and audit logs cannot be friendly if it only exposes YAML and terminal logs. The target is not a thin MVP; it is a Foundation Release.

## Decision

P0 includes a localhost-only Admin UI with setup wizard, status dashboard, project/repo binding, policy editor, approval queue, run/session viewer, audit log viewer, and doctor results.

## Consequences

- Onboarding becomes accessible to non-expert users.
- Policy and audit become visible rather than hidden in config files.
- The UI creates reusable components for future relay/team/plugin features.
- Admin UI must be secured from day one: localhost bind, auth token, no secret display.
