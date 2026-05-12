import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { SqliteStore } from "../../adapters/store/sqlite-store.js";
import { decideApproval, listApprovals } from "../../approvals/approval-actions.js";
import { runDoctor } from "../../cli/doctor.js";
import { safeConfig } from "../../core/config/safe-config.js";
import { runPolicyDemo } from "../../core/policy/policy-demo.js";
import { runTask } from "../../orchestrator/task-handler.js";
const PUBLIC_ROOT = path.resolve("src/admin/public");
const DEFAULT_SMOKE_INSTRUCTION = "Print exactly CODEXCHAT_SERVICE_LIFECYCLE_OK and do not modify files.";
const SERVICE_LABEL = "ai.codexchat.gateway";
function json(res, status, body) {
    res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(body, null, 2));
}
function contentType(filePath) {
    if (filePath.endsWith(".html"))
        return "text/html; charset=utf-8";
    if (filePath.endsWith(".css"))
        return "text/css; charset=utf-8";
    if (filePath.endsWith(".js"))
        return "text/javascript; charset=utf-8";
    return "application/octet-stream";
}
function serveFile(res, urlPath) {
    const safePath = urlPath === "/" ? "/index.html" : urlPath;
    const filePath = path.resolve(PUBLIC_ROOT, `.${safePath}`);
    if (!filePath.startsWith(PUBLIC_ROOT))
        return json(res, 403, { error: "forbidden" });
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile())
        return json(res, 404, { error: "not found" });
    res.writeHead(200, { "content-type": contentType(filePath) });
    fs.createReadStream(filePath).pipe(res);
}
function readStore(config, fn) {
    const store = new SqliteStore(config);
    try {
        store.migrate();
        return fn(store);
    }
    finally {
        store.close();
    }
}
function limitParam(url, fallback) {
    const raw = Number(url.searchParams.get("limit") ?? fallback);
    if (!Number.isFinite(raw))
        return fallback;
    return raw;
}
function startSmokeRun(config, instruction) {
    let runId = "";
    const task = runTask(config, "codex", instruction, {
        onRunUpdate: (run) => {
            if (!runId)
                runId = run.id;
        },
    });
    task.catch((error) => console.error("CodexChat admin smoke task failed", error));
    if (!runId)
        throw new Error("failed to create smoke run synchronously");
    return { runId, instruction };
}
function serviceHealth(config) {
    const recentRuns = readStore(config, (store) => store.listRuns(1));
    return {
        ok: true,
        service: {
            label: SERVICE_LABEL,
            pid: process.pid,
            uptimeSeconds: Math.round(process.uptime()),
            startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(),
            node: process.version,
        },
        admin: {
            bind: config.app.adminBind,
            port: config.app.adminPort,
            url: `http://${config.app.adminBind}:${config.app.adminPort}`,
        },
        discord: {
            enabled: config.discord.enabled,
            guildConfigured: Boolean(config.discord.guildId),
            allowedChannels: config.discord.allowedChannels.length,
            allowedUsers: config.discord.allowedUsers.length,
            textFallback: config.discord.textFallback,
        },
        codex: {
            command: config.codex.command,
            sandbox: config.codex.sandbox,
        },
        recentRun: recentRuns[0] ?? null,
    };
}
function handleApi(config, req, res, url) {
    if (req.method === "GET" && url.pathname === "/api/status")
        return json(res, 200, { ok: true, app: config.app.name }), true;
    if (req.method === "GET" && url.pathname === "/api/service/health")
        return json(res, 200, serviceHealth(config)), true;
    if (req.method === "GET" && url.pathname === "/api/doctor")
        return json(res, 200, { checks: runDoctor() }), true;
    if (req.method === "GET" && url.pathname === "/api/config/safe")
        return json(res, 200, safeConfig(config)), true;
    if (req.method === "GET" && url.pathname === "/api/policy/demo")
        return json(res, 200, { decisions: runPolicyDemo(config) }), true;
    if (req.method === "GET" && url.pathname === "/api/runs") {
        return json(res, 200, { runs: readStore(config, (store) => store.listRuns(limitParam(url, 20))) }), true;
    }
    const runEventsMatch = url.pathname.match(/^\/api\/runs\/([^/]+)\/events$/);
    if (req.method === "GET" && runEventsMatch) {
        return json(res, 200, {
            runId: runEventsMatch[1],
            events: readStore(config, (store) => store.listRunEvents(runEventsMatch[1], limitParam(url, 100))),
        }), true;
    }
    if (req.method === "GET" && url.pathname === "/api/audit") {
        return json(res, 200, { audit: readStore(config, (store) => store.listAuditLogs(limitParam(url, 50))) }), true;
    }
    if (req.method === "GET" && url.pathname === "/api/approvals") {
        return json(res, 200, { approvals: listApprovals(config, limitParam(url, 50)) }), true;
    }
    const approvalDecisionMatch = url.pathname.match(/^\/api\/approvals\/([^/]+)\/(approve|deny)$/);
    if (req.method === "POST" && approvalDecisionMatch) {
        const decision = approvalDecisionMatch[2] === "approve" ? "approve" : "deny";
        const result = decideApproval(config, approvalDecisionMatch[1], decision, "admin");
        return json(res, result.ok ? 200 : 404, result), true;
    }
    if (req.method === "POST" && url.pathname === "/api/tasks/smoke") {
        const instruction = url.searchParams.get("instruction") || DEFAULT_SMOKE_INSTRUCTION;
        const run = startSmokeRun(config, instruction);
        return json(res, 202, { queued: true, ...run, runUrl: `/api/runs/${run.runId}/events` }), true;
    }
    return false;
}
export function startAdminServer(config) {
    const server = http.createServer((req, res) => {
        try {
            if (!req.url)
                return json(res, 400, { error: "missing url" });
            const url = new URL(req.url, `http://${config.app.adminBind}:${config.app.adminPort}`);
            if (handleApi(config, req, res, url))
                return;
            if (req.method !== "GET" && req.method !== "HEAD")
                return json(res, 405, { error: "method not allowed" });
            return serveFile(res, url.pathname);
        }
        catch (error) {
            return json(res, 500, { error: error instanceof Error ? error.message : String(error) });
        }
    });
    server.listen(config.app.adminPort, config.app.adminBind);
    return server;
}
