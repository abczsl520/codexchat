import { SqliteStore } from "../adapters/store/sqlite-store.js";
import type { CodexChatConfig } from "../core/config/types.js";
import { redactSecrets } from "../security/redaction.js";

export class AuditService {
  constructor(private readonly config: CodexChatConfig) {}

  append(actor: string, action: string, target: string, payload: unknown): string {
    const store = new SqliteStore(this.config);
    try {
      store.migrate();
      const safePayload = JSON.parse(redactSecrets(JSON.stringify(payload)));
      return store.appendAudit({ actor, action, target, payload: safePayload });
    } finally {
      store.close();
    }
  }
}
