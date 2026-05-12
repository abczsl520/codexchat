export type TextCommandCandidate = {
  id: string;
  content: string;
  channelId: string;
  parentChannelId?: string;
  guildId?: string;
  userId: string;
  isBot?: boolean;
  timestamp?: string;
  source: "gateway" | "rest";
};

export type TextCommand =
  | { kind: "status" }
  | { kind: "approvals" }
  | { kind: "approve" | "deny"; approvalId: string }
  | { kind: "task"; instruction: string };

export function parseTextCommand(content: string): TextCommand | null {
  const trimmed = content.trim();
  if (trimmed === "/codexchat" || trimmed === "/codexchat status") return { kind: "status" };
  if (trimmed === "/codexchat approvals") return { kind: "approvals" };
  const approvalMatch = trimmed.match(/^\/codexchat\s+(approve|deny)\s+(\S+)$/i);
  if (approvalMatch) return { kind: approvalMatch[1].toLowerCase() as "approve" | "deny", approvalId: approvalMatch[2] };
  const taskPrefix = "/codexchat task";
  if (!trimmed.startsWith(taskPrefix)) return null;
  const instruction = trimmed.slice(taskPrefix.length).trim().replace(/^instruction\s*:\s*/i, "");
  if (!instruction) return { kind: "status" };
  return { kind: "task", instruction };
}
