import { execFileSync } from "node:child_process";
const SERVICE = "ai.codexchat";
export function buildKeychainRef(account) {
    return { service: SERVICE, account };
}
export function readSecret(ref) {
    try {
        return execFileSync("security", ["find-generic-password", "-s", ref.service, "-a", ref.account, "-w"], {
            encoding: "utf8",
            stdio: ["ignore", "pipe", "ignore"],
        }).trim();
    }
    catch {
        return null;
    }
}
export function writeSecret(ref, value) {
    execFileSync("security", ["add-generic-password", "-U", "-s", ref.service, "-a", ref.account, "-w", value], {
        stdio: "ignore",
    });
}
export function hasSecurityCli() {
    try {
        execFileSync("which", ["security"], { stdio: "ignore" });
        return true;
    }
    catch {
        return false;
    }
}
