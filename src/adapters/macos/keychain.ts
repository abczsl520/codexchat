import { execFileSync } from "node:child_process";

const SERVICE = "ai.codexchat";

export type KeychainRef = {
  service: string;
  account: string;
};

export function buildKeychainRef(account: string): KeychainRef {
  return { service: SERVICE, account };
}

export function readSecret(ref: KeychainRef): string | null {
  try {
    return execFileSync("security", ["find-generic-password", "-s", ref.service, "-a", ref.account, "-w"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

export function writeSecret(ref: KeychainRef, value: string): void {
  execFileSync("security", ["add-generic-password", "-U", "-s", ref.service, "-a", ref.account, "-w", value], {
    stdio: "ignore",
  });
}

export function hasSecurityCli(): boolean {
  try {
    execFileSync("which", ["security"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}
