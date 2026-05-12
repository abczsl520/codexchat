import os from "node:os";
import { execFileSync } from "node:child_process";
import { ensureRuntimeDirs, loadConfig } from "../core/config/loader.js";
import { hasSecurityCli } from "../adapters/macos/keychain.js";
import { checkStore } from "../adapters/store/store-health.js";
import { resolveUserPath } from "../utils/paths.js";

export type DoctorCheck = {
  name: string;
  ok: boolean;
  detail: string;
};

function commandExists(command: string): boolean {
  try {
    execFileSync("which", [command], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

export function runDoctor(): DoctorCheck[] {
  const { config, source } = loadConfig();
  ensureRuntimeDirs(config);
  const store = checkStore(config);
  const nodeMajor = Number(process.versions.node.split(".")[0] ?? 0);
  const hasGit = commandExists("git");
  const hasCodex = commandExists(config.codex.command);
  const hasSecurity = hasSecurityCli();
  return [
    { name: "platform", ok: process.platform === "darwin", detail: `${os.type()} ${os.release()}` },
    { name: "node", ok: nodeMajor >= 22, detail: process.versions.node },
    { name: "git", ok: hasGit, detail: hasGit ? "found" : "missing" },
    { name: "codex", ok: hasCodex, detail: hasCodex ? config.codex.command : "missing" },
    { name: "config", ok: true, detail: source },
    { name: "dataDir", ok: true, detail: resolveUserPath(config.paths.dataDir) },
    { name: "sqlite", ok: store.ok, detail: `audit=${store.auditCount}, migrations=${store.appliedMigrations.length}` },
    { name: "keychain", ok: hasSecurity, detail: hasSecurity ? "security CLI found" : "security CLI missing" },
    { name: "adminBind", ok: config.app.adminBind === "127.0.0.1", detail: config.app.adminBind },
  ];
}
