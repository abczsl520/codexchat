import type { CodexChatConfig } from "../../core/config/types.js";
import { SqliteStore } from "./sqlite-store.js";

export type StoreHealth = {
  ok: boolean;
  appliedMigrations: string[];
  auditCount: number;
};

export function checkStore(config: CodexChatConfig): StoreHealth {
  const store = new SqliteStore(config);
  try {
    const appliedMigrations = store.migrate();
    return {
      ok: true,
      appliedMigrations,
      auditCount: store.count("audit_logs"),
    };
  } finally {
    store.close();
  }
}
