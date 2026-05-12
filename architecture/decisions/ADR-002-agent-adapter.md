# ADR-002: AgentAdapter is P0 Architecture

Status: Accepted
Date: 2026-05-11

## Context

CodexChat starts with Codex, but hardcoding Codex CLI into session/orchestrator logic would create expensive future rewrites. Codex CLI itself may change output formats and lifecycle behavior.

## Decision

Define `AgentAdapter` as a first-class P0 interface. Implement only `CodexCliAdapter` plus `MockAgentAdapter` in P0.

## Consequences

- Session/orchestrator/policy can be tested without real Codex.
- Future adapters can be added without changing core state and approval logic.
- The interface contract becomes part of the long-term public architecture.
