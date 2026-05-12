import { SqliteStore } from "../adapters/store/sqlite-store.js";
import { redactSecrets } from "../security/redaction.js";
export class AuditService {
    config;
    constructor(config) {
        this.config = config;
    }
    append(actor, action, target, payload) {
        const store = new SqliteStore(this.config);
        try {
            store.migrate();
            const safePayload = JSON.parse(redactSecrets(JSON.stringify(payload)));
            return store.appendAudit({ actor, action, target, payload: safePayload });
        }
        finally {
            store.close();
        }
    }
}
