import { SlashCommandBuilder } from "discord.js";

export function buildCodexChatCommand() {
  return new SlashCommandBuilder()
    .setName("codexchat")
    .setDescription("Control local Codex through CodexChat")
    .addSubcommand((subcommand) =>
      subcommand
        .setName("task")
        .setDescription("Queue a local Codex task")
        .addStringOption((option) => option.setName("instruction").setDescription("What Codex should do").setRequired(true)),
    )
    .addSubcommand((subcommand) => subcommand.setName("status").setDescription("Show CodexChat status"))
    .addSubcommand((subcommand) => subcommand.setName("approvals").setDescription("List pending CodexChat approvals"))
    .addSubcommand((subcommand) =>
      subcommand
        .setName("approve")
        .setDescription("Approve and resume a CodexChat approval")
        .addStringOption((option) => option.setName("approval_id").setDescription("Approval id").setRequired(true)),
    )
    .addSubcommand((subcommand) =>
      subcommand
        .setName("deny")
        .setDescription("Deny a CodexChat approval")
        .addStringOption((option) => option.setName("approval_id").setDescription("Approval id").setRequired(true)),
    );
}
