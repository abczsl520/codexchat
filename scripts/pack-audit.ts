import { execFileSync } from "node:child_process";

type PackFile = { path: string; size: number };
type PackResult = { filename: string; files: PackFile[]; unpackedSize: number };

const REQUIRED_PATHS = [
  "package.json",
  "README.md",
  "LICENSE",
  "CHANGELOG.md",
  "SECURITY.md",
  "CONTRIBUTING.md",
  "CODE_OF_CONDUCT.md",
  "GOVERNANCE.md",
  "config/default.yaml",
  "config/example.yaml",
  "docs/RELEASE_CHECKLIST.md",
  "docs/DISCORD_BOT_SETUP.md",
  "docs/CONFIGURATION.md",
  "dist/src/cli/index.js",
  "dist/src/release/release-readiness.js",
];

const FORBIDDEN_PATTERNS = [
  /^node_modules\//,
  /^\.git\//,
  /^\.codexchat\//,
  /^\.openclaw\//,
  /^\.agent-state\//,
  /(^|\/)\.env(\.|$)/,
  /(^|\/).+\.(db|sqlite|sqlite3|log)$/,
  /(^|\/).+\.(pem|key|p12|pfx)$/,
];

const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/[MN][A-Za-z\d]{23}\.[\w-]{6}\.[\w-]{27,}/, "Discord bot token"],
  [/sk-[A-Za-z0-9]{20,}/, "OpenAI-style API key"],
  [/BEGIN (RSA |OPENSSH |EC )?PRIVATE KEY/, "private key"],
];

const output = execFileSync("npm", ["pack", "--dry-run", "--json"], { encoding: "utf8" });
const result = JSON.parse(output)[0] as PackResult;
const paths = result.files.map((file) => file.path);
const failures: string[] = [];

for (const required of REQUIRED_PATHS) {
  if (!paths.includes(required)) failures.push(`missing required package file: ${required}`);
}
for (const packedPath of paths) {
  if (FORBIDDEN_PATTERNS.some((pattern) => pattern.test(packedPath))) failures.push(`forbidden package file: ${packedPath}`);
  for (const [pattern, label] of SECRET_PATTERNS) if (pattern.test(packedPath)) failures.push(`secret-like package path: ${packedPath} (${label})`);
}

if (result.files.length > 220) failures.push(`package has too many files: ${result.files.length}`);
if (result.unpackedSize > 1_500_000) failures.push(`package unpacked size too large: ${result.unpackedSize}`);

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log(`pack audit passed: ${result.filename}, files=${result.files.length}, unpackedSize=${result.unpackedSize}`);
