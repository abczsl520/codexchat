import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const LABEL = "ai.codexchat.gateway";

export function launchAgentPath(): string {
  return path.join(os.homedir(), "Library/LaunchAgents", `${LABEL}.plist`);
}

export function renderLaunchAgent(nodePath: string, entryPath: string, cwd: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${nodePath}</string>
    <string>${entryPath}</string>
    <string>admin</string>
  </array>
  <key>WorkingDirectory</key><string>${cwd}</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>${os.homedir()}/Library/Logs/CodexChat/gateway.out.log</string>
  <key>StandardErrorPath</key><string>${os.homedir()}/Library/Logs/CodexChat/gateway.err.log</string>
</dict>
</plist>
`;
}

export function writeLaunchAgent(plist: string): string {
  const target = launchAgentPath();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, plist, "utf8");
  return target;
}
