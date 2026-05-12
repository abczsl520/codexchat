import fs from "node:fs";
import path from "node:path";
const ROOT = process.cwd();
const MAX_TS_LINES = 400;
const EXCLUDED_DIRS = new Set(["node_modules", ".git", "dist", "coverage"]);
function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
        if (entry.isDirectory()) {
            if (!EXCLUDED_DIRS.has(entry.name))
                files.push(...walk(path.join(dir, entry.name)));
        }
        else if (entry.isFile())
            files.push(path.join(dir, entry.name));
    }
    return files;
}
const failures = [];
for (const file of walk(path.join(ROOT, "src"))) {
    if (!file.endsWith(".ts"))
        continue;
    const rel = path.relative(ROOT, file);
    const text = fs.readFileSync(file, "utf8");
    const lines = text.split("\n").length;
    if (lines > MAX_TS_LINES)
        failures.push(`${rel} has ${lines} lines (max ${MAX_TS_LINES})`);
    if (text.includes("TODO: security"))
        failures.push(`${rel} contains unresolved TODO: security`);
}
if (failures.length > 0) {
    console.error(failures.join("\n"));
    process.exit(1);
}
console.log("lint checks passed");
