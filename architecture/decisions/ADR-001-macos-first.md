# ADR-001: macOS-first Foundation Release

Status: Accepted
Date: 2026-05-11

## Context

The first target should be directly testable on the current machine. CodexChat is local-first and needs long-running service behavior, local secrets, local SQLite, local Codex, and Discord integration. macOS is the fastest path to real end-to-end testing.

## Decision

P0 targets macOS 14+/15+ on Apple Silicon as Tier 1. Linux and WSL2 are later tiers. Native Windows is not promised in P0.

## Consequences

- We can test launchd, Keychain, local Admin UI, SQLite, Codex CLI, and Discord directly.
- The macOS service and security paths become high-quality before expanding platforms.
- Cross-platform abstractions must exist, but only macOS implementation is required in P0.
