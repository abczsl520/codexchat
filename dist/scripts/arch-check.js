import fs from "node:fs";
import path from "node:path";
const root = process.cwd();
const failures = [];
function walk(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (["node_modules", "dist"].includes(entry.name))
                return [];
            return walk(full);
        }
        return [full];
    });
}
for (const file of walk(path.join(root, "src"))) {
    if (!file.endsWith(".ts"))
        continue;
    const rel = path.relative(root, file);
    const content = fs.readFileSync(file, "utf8");
    const lines = content.split("\n").length;
    if (lines > 400)
        failures.push(`${rel} has ${lines} lines`);
    if (rel.startsWith("src/core/") && content.includes("../adapters/")) {
        failures.push(`${rel} imports adapter from core`);
    }
}
if (failures.length > 0) {
    console.error(failures.join("\n"));
    process.exit(1);
}
console.log("architecture checks passed");
