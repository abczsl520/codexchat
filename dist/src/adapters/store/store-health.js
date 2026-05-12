import { SqliteStore } from "./sqlite-store.js";
export function checkStore(config) {
    const store = new SqliteStore(config);
    try {
        const appliedMigrations = store.migrate();
        return {
            ok: true,
            appliedMigrations,
            auditCount: store.count("audit_logs"),
        };
    }
    finally {
        store.close();
    }
}
