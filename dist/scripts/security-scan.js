import fs from "node:fs";
import path from "node:path";
const ROOT = process.cwd();
const EXCLUDED_DIRS = new Set(["node_modules", ".git", "dist", "coverage", ".turbo"]);
const SCANNED_EXTENSIONS = new Set([".ts", ".js", ".json", ".yaml", ".yml", ".md", ".sh"]);
const SECRET_PATTERNS = [
    [/[MN][A-Za-z\d]{23}\.[\w-]{6}\.[\w-]{27,}/, "discord bot token"],
    [/sk-[A-Za-z0-9]{20,}/, "OpenAI-style API key"],
    [/BEGIN (RSA |OPENSSH |EC )?PRIVATE KEY/, "private key"],
    [/Authorization:\s*Bearer\s+[A-Za-z0-9._-]{20,}/i, "bearer token"],
];
function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (!EXCLUDED_DIRS.has(entry.name))
                files.push(...walk(full));
        }
        else if (entry.isFile() && SCANNED_EXTENSIONS.has(path.extname(entry.name)))
            files.push(full);
    }
    return files;
}
const failures = [];
for (const file of walk(ROOT)) {
    const rel = path.relative(ROOT, file);
    const text = fs.readFileSync(file, "utf8");
    for (const [pattern, name] of SECRET_PATTERNS) {
        if (pattern.test(text))
            failures.push(`${rel}: possible ${name}`);
    }
}
if (failures.length > 0) {
    console.error(failures.join("\n"));
    process.exit(1);
}
console.log("security scan passed");
