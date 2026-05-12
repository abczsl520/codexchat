import assert from "node:assert/strict";
import { buildCodexChatCommand } from "../src/adapters/discord/command-builder.js";
import { nextSnowflakeCursor, shouldAdvanceGatewayCursor } from "../src/adapters/discord/cursor.js";
import { runDiscordInboundSmoke } from "../src/adapters/discord/inbound-smoke.js";
import { runDiscordPollerSmoke } from "../src/adapters/discord/poller-smoke.js";
import { runDiscordSlashSmoke } from "../src/adapters/discord/slash-smoke.js";
import { parseTextCommand } from "../src/adapters/discord/text-commands.js";
import { loadConfig } from "../src/core/config/loader.js";
import { PolicyEngine } from "../src/core/policy/policy-engine.js";
async function main() {
    const { config } = loadConfig();
    assert.deepEqual(parseTextCommand("/codexchat status"), { kind: "status" });
    assert.deepEqual(parseTextCommand("/codexchat approvals"), { kind: "approvals" });
    assert.deepEqual(parseTextCommand("/codexchat approve approval_1"), { kind: "approve", approvalId: "approval_1" });
    assert.deepEqual(parseTextCommand("/codexchat deny approval_1"), { kind: "deny", approvalId: "approval_1" });
    assert.deepEqual(parseTextCommand("/codexchat task instruction:Print OK"), { kind: "task", instruction: "Print OK" });
    const commandJson = buildCodexChatCommand().toJSON();
    const subcommands = new Set((commandJson.options ?? []).map((option) => option.name));
    for (const expected of ["status", "task", "approvals", "approve", "deny"])
        assert.equal(subcommands.has(expected), true);
    assert.equal(shouldAdvanceGatewayCursor({ id: "m1", content: "" }), false);
    assert.equal(shouldAdvanceGatewayCursor({ id: "m2", content: null }), false);
    assert.equal(shouldAdvanceGatewayCursor({ id: "m3", content: "/codexchat status" }), true);
    assert.equal(nextSnowflakeCursor(undefined, "10"), "10");
    assert.equal(nextSnowflakeCursor("10", "9"), "10");
    assert.equal(nextSnowflakeCursor("10", "11"), "11");
    const policy = new PolicyEngine(config);
    const low = policy.evaluateCommand({ subject: {}, projectRoot: process.cwd(), command: "Print hello" });
    assert.equal(low.allowed, true);
    const high = policy.evaluateCommand({ subject: {}, projectRoot: process.cwd(), command: "rm -rf /tmp/codexchat-test" });
    assert.equal(high.needsApproval, true);
    assert.equal((await runDiscordInboundSmoke()).ok, true);
    assert.equal((await runDiscordSlashSmoke()).ok, true);
    assert.equal((await runDiscordPollerSmoke()).ok, true);
    console.log("smoke tests passed");
}
main().catch((error) => {
    console.error(error);
    process.exit(1);
});
