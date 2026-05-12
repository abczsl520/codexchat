import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { resolveUserPath } from "../utils/paths.js";
const execFileAsync = promisify(execFile);
export async function createGitWorktreeEnvironment(config, run) {
    const sourceProjectRoot = process.cwd();
    assertNotDenied(config, sourceProjectRoot, "projectRoot");
    const repoRoot = await git(sourceProjectRoot, ["rev-parse", "--show-toplevel"]);
    const head = await git(repoRoot, ["rev-parse", "--verify", "HEAD"]);
    const projectRel = path.relative(repoRoot, sourceProjectRoot);
    if (projectRel.startsWith("..") || path.isAbsolute(projectRel))
        throw new Error("projectRoot is outside git repository");
    const dataDir = resolveUserPath(config.paths.dataDir);
    const worktreesDir = path.join(dataDir, "worktrees");
    const repoWorktreeRoot = path.join(worktreesDir, run.id, "repo");
    await fs.mkdir(path.dirname(repoWorktreeRoot), { recursive: true });
    await execFileAsync("git", ["-C", repoRoot, "worktree", "add", "--detach", repoWorktreeRoot, head]);
    const projectWorktreeRoot = path.join(repoWorktreeRoot, projectRel);
    if (!(await exists(projectWorktreeRoot)))
        await copyProjectSnapshot(sourceProjectRoot, projectWorktreeRoot);
    assertNotDenied(config, projectWorktreeRoot, "worktreeRoot");
    return {
        projectRoot: sourceProjectRoot,
        worktreeRoot: projectWorktreeRoot,
        allowedPaths: [projectWorktreeRoot, dataDir],
        timeoutMs: config.policy.runTimeoutSeconds * 1000,
        outputLimitBytes: config.policy.outputLimitBytes,
        cleanup: async () => {
            await cleanupWorktree(repoRoot, repoWorktreeRoot);
        },
    };
}
async function exists(candidate) {
    try {
        await fs.access(candidate);
        return true;
    }
    catch {
        return false;
    }
}
async function copyProjectSnapshot(source, target) {
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.cp(source, target, {
        recursive: true,
        filter: (candidate) => {
            const name = path.basename(candidate);
            return !["node_modules", ".git", "dist", ".next", "coverage"].includes(name);
        },
    });
}
async function cleanupWorktree(repoRoot, repoWorktreeRoot) {
    try {
        await execFileAsync("git", ["-C", repoRoot, "worktree", "remove", "--force", repoWorktreeRoot]);
    }
    catch {
        await fs.rm(repoWorktreeRoot, { recursive: true, force: true });
    }
    await fs.rm(path.dirname(repoWorktreeRoot), { recursive: true, force: true });
}
async function git(cwd, args) {
    const { stdout } = await execFileAsync("git", ["-C", cwd, ...args]);
    return stdout.trim();
}
function assertNotDenied(config, candidate, label) {
    const resolved = resolveUserPath(candidate);
    for (const denied of config.policy.deniedPaths) {
        const deniedPath = resolveUserPath(denied);
        if (resolved === deniedPath || resolved.startsWith(`${deniedPath}${path.sep}`)) {
            throw new Error(`${label} is inside denied path: ${denied}`);
        }
    }
}
