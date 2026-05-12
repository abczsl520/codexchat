import fs from "node:fs";
import path from "node:path";
const REQUIRED_FILES = [
    "README.md",
    "LICENSE",
    "CHANGELOG.md",
    "SECURITY.md",
    "CONTRIBUTING.md",
    "CODE_OF_CONDUCT.md",
    "GOVERNANCE.md",
    "config/default.yaml",
    "config/example.yaml",
    "docs/MACOS_INSTALL.md",
    "docs/CONFIGURATION.md",
    "docs/DISCORD_BOT_SETUP.md",
    "docs/SECURITY_ARCHITECTURE.md",
    "docs/THREAT_MODEL.md",
    "docs/RELEASE_CHECKLIST.md",
];
const REQUIRED_SCRIPTS = [
    "typecheck",
    "lint",
    "test",
    "security:scan",
    "arch:check",
    "build",
    "release:check",
    "pack:check",
    "service:install",
    "service:status",
    "service:uninstall",
];
const SECRET_PATTERNS = [
    [/[MN][A-Za-z\d]{23}\.[\w-]{6}\.[\w-]{27,}/, "Discord bot token"],
    [/sk-[A-Za-z0-9]{20,}/, "OpenAI-style key"],
    [/BEGIN (RSA |OPENSSH |EC )?PRIVATE KEY/, "private key"],
];
export function runReleaseReadiness(root = process.cwd()) {
    const checks = [];
    checkRequiredFiles(root, checks);
    checkPackage(root, checks);
    checkDocs(root, checks);
    checkConfig(root, checks);
    checkSecretPatterns(root, checks);
    const ok = checks.every((check) => check.severity !== "fail");
    return { ok, checks };
}
export function formatReleaseReadiness(result) {
    const icon = { pass: "✅", warn: "⚠️", fail: "❌" };
    const lines = [`${result.ok ? "✅" : "❌"} release readiness ${result.ok ? "passed" : "failed"}`];
    for (const check of result.checks)
        lines.push(`${icon[check.severity]} ${check.name}: ${check.detail}`);
    return lines.join("\n");
}
function checkRequiredFiles(root, checks) {
    const missing = REQUIRED_FILES.filter((file) => !fs.existsSync(path.join(root, file)));
    checks.push({
        name: "required files",
        severity: missing.length === 0 ? "pass" : "fail",
        detail: missing.length === 0 ? `${REQUIRED_FILES.length} files present` : `missing ${missing.join(", ")}`,
    });
}
function checkPackage(root, checks) {
    const pkg = readJson(path.join(root, "package.json"));
    const scripts = (pkg.scripts ?? {});
    const missingScripts = REQUIRED_SCRIPTS.filter((script) => !scripts[script]);
    checks.push({
        name: "package scripts",
        severity: missingScripts.length === 0 ? "pass" : "fail",
        detail: missingScripts.length === 0 ? "quality/service scripts present" : `missing ${missingScripts.join(", ")}`,
    });
    checks.push({
        name: "package metadata",
        severity: pkg.name === "codexchat" && Boolean(pkg.version) && pkg.license === "Apache-2.0" ? "pass" : "fail",
        detail: `name=${String(pkg.name)} version=${String(pkg.version)} license=${String(pkg.license)}`,
    });
    checks.push({
        name: "npm publish posture",
        severity: pkg.private === true ? "warn" : "pass",
        detail: pkg.private === true ? "package is private; ok for Foundation/local release, blocker for npm publish" : "package is publishable",
    });
    const bin = (pkg.bin ?? {});
    const files = (pkg.files ?? []);
    checks.push({
        name: "package contents posture",
        severity: bin.codexchat === "dist/src/cli/index.js" && files.includes("dist/") && files.includes("config/") ? "pass" : "fail",
        detail: `bin=${bin.codexchat ?? "missing"} files=${files.length}`,
    });
}
function checkDocs(root, checks) {
    const readme = readText(root, "README.md");
    const setup = readText(root, "docs/DISCORD_BOT_SETUP.md");
    const configuration = readText(root, "docs/CONFIGURATION.md");
    const release = readText(root, "docs/RELEASE_CHECKLIST.md");
    const changelog = readText(root, "CHANGELOG.md");
    checks.push(requiredPhrases("README", readme, ["Quality Gates", "Automation-only Discord smoke tests", "Discord Threads", "Policy"]));
    checks.push(requiredPhrases("Discord setup docs", setup, ["Token rotation checklist", "macOS Keychain", "applications.commands", "discord-thread-smoke"]));
    checks.push(requiredPhrases("configuration docs", configuration, ["allowedGuilds", "allowedChannels", "allowedUsers", "textFallback", "tokenRef"]));
    checks.push(requiredPhrases("release checklist", release, ["Manual security blockers", "Automated checks", "Rollback", "package.json.private=false", "pack:check"]));
    checks.push(requiredPhrases("changelog", changelog, ["0.0.1-foundation.0", "Security posture", "Verified gates"]));
}
function checkConfig(root, checks) {
    const defaults = readText(root, "config/default.yaml");
    const example = readText(root, "config/example.yaml");
    checks.push(requiredPhrases("default config security", defaults, ["adminBind: 127.0.0.1", "defaultRisk: deny", "tokenRef: codexchat.discord.token", "autoPush: false"]));
    checks.push(requiredPhrases("example config", example, ["Never put a Discord bot token", "allowedGuilds", "allowedChannels", "allowedUsers"]));
}
function checkSecretPatterns(root, checks) {
    const failures = [];
    for (const file of walk(root)) {
        const rel = path.relative(root, file);
        const text = fs.readFileSync(file, "utf8");
        for (const [pattern, label] of SECRET_PATTERNS)
            if (pattern.test(text))
                failures.push(`${rel}: ${label}`);
    }
    checks.push({
        name: "secret patterns",
        severity: failures.length === 0 ? "pass" : "fail",
        detail: failures.length === 0 ? "no obvious committed secrets" : failures.join("; "),
    });
}
function requiredPhrases(name, text, phrases) {
    const missing = phrases.filter((phrase) => !text.includes(phrase));
    return {
        name,
        severity: missing.length === 0 ? "pass" : "fail",
        detail: missing.length === 0 ? "required release content present" : `missing ${missing.join(", ")}`,
    };
}
function readJson(file) {
    return JSON.parse(fs.readFileSync(file, "utf8"));
}
function readText(root, rel) {
    return fs.readFileSync(path.join(root, rel), "utf8");
}
function walk(dir) {
    const excluded = new Set(["node_modules", ".git", "dist", "coverage", ".turbo"]);
    const allowed = new Set([".ts", ".js", ".json", ".yaml", ".yml", ".md", ".sh"]);
    const files = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (!excluded.has(entry.name))
                files.push(...walk(full));
        }
        else if (entry.isFile() && allowed.has(path.extname(entry.name)))
            files.push(full);
    }
    return files;
}
