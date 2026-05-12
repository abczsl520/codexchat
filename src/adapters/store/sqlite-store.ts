import crypto from "node:crypto";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { AgentEvent } from "../../core/agent/types.js";
import type { CodexChatConfig } from "../../core/config/types.js";
import type { RunState } from "../../core/session/states.js";
import { resolveUserPath } from "../../utils/paths.js";
import { MIGRATIONS } from "./migrations.js";

type AuditInput = {
  actor: string;
  action: string;
  target: string;
  payload: unknown;
};

export type StoredRun = {
  id: string;
  sessionId: string | null;
  instruction: string;
  state: string;
  guildId: string | null;
  channelId: string | null;
  threadId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type StoredRunEvent = {
  id: number;
  runId: string;
  eventType: string;
  payload: unknown;
  createdAt: string;
};

export type StoredAuditLog = {
  id: number;
  ts: string;
  actor: string;
  action: string;
  target: string;
  payload: unknown;
  prevHash: string | null;
  hash: string;
};

export type StoredApproval = {
  id: string;
  runId: string;
  state: string;
  reason: string;
  createdAt: string;
  updatedAt: string;
};

export class SqliteStore {
  private readonly db: DatabaseSync;

  constructor(config: CodexChatConfig) {
    const dbPath = path.join(resolveUserPath(config.paths.dataDir), "codexchat.db");
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL");
    this.db.exec("PRAGMA foreign_keys = ON");
  }

  migrate(): string[] {
    this.db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
    const applied: string[] = [];
    for (const migration of MIGRATIONS) {
      const row = this.db.prepare("SELECT id FROM schema_migrations WHERE id = ?").get(migration.id);
      if (row) continue;
      this.db.exec(migration.sql);
      this.db.prepare("INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)").run(migration.id, new Date().toISOString());
      applied.push(migration.id);
    }
    return applied;
  }

  upsertRun(input: {
    id: string;
    sessionId?: string | null;
    instruction: string;
    state: RunState | string;
    guildId?: string | null;
    channelId?: string | null;
    threadId?: string | null;
    createdAt: string;
    updatedAt: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO runs (id, session_id, instruction, state, guild_id, channel_id, thread_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           session_id = excluded.session_id,
           instruction = excluded.instruction,
           state = excluded.state,
           guild_id = COALESCE(excluded.guild_id, runs.guild_id),
           channel_id = COALESCE(excluded.channel_id, runs.channel_id),
           thread_id = COALESCE(excluded.thread_id, runs.thread_id),
           updated_at = excluded.updated_at`,
      )
      .run(
        input.id,
        input.sessionId ?? null,
        input.instruction,
        input.state,
        input.guildId ?? null,
        input.channelId ?? null,
        input.threadId ?? null,
        input.createdAt,
        input.updatedAt,
      );
  }

  appendRunEvent(runId: string, event: AgentEvent): void {
    this.db
      .prepare("INSERT INTO run_events (run_id, event_type, payload_json, created_at) VALUES (?, ?, ?, ?)")
      .run(runId, event.type, JSON.stringify(event), new Date().toISOString());
  }

  getRun(id: string): StoredRun | null {
    const row = this.db
      .prepare("SELECT id, session_id, instruction, state, guild_id, channel_id, thread_id, created_at, updated_at FROM runs WHERE id = ?")
      .get(id) as
      | {
          id: string;
          session_id: string | null;
          instruction: string;
          state: string;
          guild_id: string | null;
          channel_id: string | null;
          thread_id: string | null;
          created_at: string;
          updated_at: string;
        }
      | undefined;
    return row
      ? {
          id: row.id,
          sessionId: row.session_id,
          instruction: row.instruction,
          state: row.state,
          guildId: row.guild_id,
          channelId: row.channel_id,
          threadId: row.thread_id,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        }
      : null;
  }

  updateRunState(id: string, state: string): StoredRun | null {
    const current = this.getRun(id);
    if (!current) return null;
    const updated = { ...current, state, updatedAt: new Date().toISOString() };
    this.upsertRun({
      id: updated.id,
      sessionId: updated.sessionId,
      instruction: updated.instruction,
      state: updated.state,
      guildId: updated.guildId,
      channelId: updated.channelId,
      threadId: updated.threadId,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    });
    return updated;
  }

  bindRunDiscordThread(runId: string, binding: { guildId?: string; channelId?: string; threadId?: string }): StoredRun | null {
    const current = this.getRun(runId);
    if (!current) return null;
    this.upsertRun({
      id: current.id,
      sessionId: current.sessionId,
      instruction: current.instruction,
      state: current.state,
      guildId: binding.guildId ?? current.guildId,
      channelId: binding.channelId ?? current.channelId,
      threadId: binding.threadId ?? current.threadId,
      createdAt: current.createdAt,
      updatedAt: new Date().toISOString(),
    });
    return this.getRun(runId);
  }

  listRuns(limit = 20): StoredRun[] {
    const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 100);
    const rows = this.db
      .prepare("SELECT id, session_id, instruction, state, guild_id, channel_id, thread_id, created_at, updated_at FROM runs ORDER BY updated_at DESC LIMIT ?")
      .all(safeLimit) as Array<{
      id: string;
      session_id: string | null;
      instruction: string;
      state: string;
      guild_id: string | null;
      channel_id: string | null;
      thread_id: string | null;
      created_at: string;
      updated_at: string;
    }>;
    return rows.map((row) => ({
      id: row.id,
      sessionId: row.session_id,
      instruction: row.instruction,
      state: row.state,
      guildId: row.guild_id,
      channelId: row.channel_id,
      threadId: row.thread_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  listRunEvents(runId: string, limit = 100): StoredRunEvent[] {
    const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 500);
    const rows = this.db
      .prepare("SELECT id, run_id, event_type, payload_json, created_at FROM run_events WHERE run_id = ? ORDER BY id ASC LIMIT ?")
      .all(runId, safeLimit) as Array<{ id: number; run_id: string; event_type: string; payload_json: string; created_at: string }>;
    return rows.map((row) => ({
      id: row.id,
      runId: row.run_id,
      eventType: row.event_type,
      payload: this.parseJson(row.payload_json),
      createdAt: row.created_at,
    }));
  }

  upsertApproval(input: StoredApproval): void {
    this.db
      .prepare(
        `INSERT INTO approvals (id, run_id, state, reason, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           state = excluded.state,
           reason = excluded.reason,
           updated_at = excluded.updated_at`,
      )
      .run(input.id, input.runId, input.state, input.reason, input.createdAt, input.updatedAt);
  }

  listApprovals(limit = 50): StoredApproval[] {
    const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 200);
    const rows = this.db
      .prepare("SELECT id, run_id, state, reason, created_at, updated_at FROM approvals ORDER BY updated_at DESC LIMIT ?")
      .all(safeLimit) as Array<{ id: string; run_id: string; state: string; reason: string; created_at: string; updated_at: string }>;
    return rows.map((row) => this.mapApproval(row));
  }

  getApproval(id: string): StoredApproval | null {
    const row = this.db
      .prepare("SELECT id, run_id, state, reason, created_at, updated_at FROM approvals WHERE id = ?")
      .get(id) as { id: string; run_id: string; state: string; reason: string; created_at: string; updated_at: string } | undefined;
    return row ? this.mapApproval(row) : null;
  }

  updateApprovalState(id: string, state: string): StoredApproval | null {
    const current = this.getApproval(id);
    if (!current) return null;
    const updated = { ...current, state, updatedAt: new Date().toISOString() };
    this.upsertApproval(updated);
    return updated;
  }

  appendAudit(input: AuditInput): string {
    const previous = this.db.prepare("SELECT hash FROM audit_logs ORDER BY id DESC LIMIT 1").get() as { hash?: string } | undefined;
    const ts = new Date().toISOString();
    const payloadJson = JSON.stringify(input.payload);
    const hash = this.hashAudit(ts, input, payloadJson, previous?.hash ?? null);
    this.db.prepare(
      "INSERT INTO audit_logs (ts, actor, action, target, payload_json, prev_hash, hash) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run(ts, input.actor, input.action, input.target, payloadJson, previous?.hash ?? null, hash);
    return hash;
  }

  listAuditLogs(limit = 50): StoredAuditLog[] {
    const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 200);
    const rows = this.db
      .prepare("SELECT id, ts, actor, action, target, payload_json, prev_hash, hash FROM audit_logs ORDER BY id DESC LIMIT ?")
      .all(safeLimit) as Array<{
      id: number;
      ts: string;
      actor: string;
      action: string;
      target: string;
      payload_json: string;
      prev_hash: string | null;
      hash: string;
    }>;
    return rows.map((row) => ({
      id: row.id,
      ts: row.ts,
      actor: row.actor,
      action: row.action,
      target: row.target,
      payload: this.parseJson(row.payload_json),
      prevHash: row.prev_hash,
      hash: row.hash,
    }));
  }

  count(table: string): number {
    if (!/^[a-z_]+$/.test(table)) throw new Error(`Unsafe table name: ${table}`);
    const row = this.db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number };
    return row.count;
  }

  close(): void {
    this.db.close();
  }

  private mapApproval(row: {
    id: string;
    run_id: string;
    state: string;
    reason: string;
    created_at: string;
    updated_at: string;
  }): StoredApproval {
    return {
      id: row.id,
      runId: row.run_id,
      state: row.state,
      reason: row.reason,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private parseJson(value: string): unknown {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }

  private hashAudit(ts: string, input: AuditInput, payloadJson: string, prevHash: string | null): string {
    return crypto.createHash("sha256").update(JSON.stringify({ ts, ...input, payloadJson, prevHash })).digest("hex");
  }
}
