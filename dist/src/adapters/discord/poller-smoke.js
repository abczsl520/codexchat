import assert from "node:assert/strict";
import { pollTextCommandChannels } from "./text-poller.js";
export async function runDiscordPollerSmoke() {
    const handled = [];
    const requestedPaths = [];
    const cursors = new Map();
    let cachedGuildChannels;
    const first = await pollTextCommandChannels({
        guildId: "guild_smoke",
        allowedChannels: ["parent_allowed"],
        cursors,
        fetch: async (path) => fetchMock(path, requestedPaths),
        handleCandidate: async (candidate) => {
            handled.push(candidate);
        },
    });
    assert.deepEqual(first.channels.map((channel) => channel.id), ["parent_allowed", "thread_allowed"]);
    assert.deepEqual(first.requestedPaths, ["/channels/parent_allowed/messages?limit=10", "/channels/thread_allowed/messages?limit=10"]);
    assert.deepEqual(handled.map((candidate) => candidate.id), ["100", "101", "200", "201"]);
    assert.equal(handled.find((candidate) => candidate.id === "200")?.parentChannelId, "parent_allowed");
    assert.equal(cursors.get("parent_allowed"), "101");
    assert.equal(cursors.get("thread_allowed"), "201");
    const second = await pollTextCommandChannels({
        guildId: "guild_smoke",
        allowedChannels: ["parent_allowed"],
        cursors,
        fetch: async (path) => fetchMock(path, requestedPaths),
        handleCandidate: async (candidate) => {
            handled.push(candidate);
        },
    });
    assert.deepEqual(second.requestedPaths, ["/channels/parent_allowed/messages?limit=10&after=101", "/channels/thread_allowed/messages?limit=10&after=201"]);
    assert.equal(cursors.get("parent_allowed"), "102");
    assert.equal(cursors.get("thread_allowed"), "202");
    assert.equal(handled.some((candidate) => candidate.id === "300"), false);
    const noAllowedCursors = new Map();
    const noAllowed = await pollTextCommandChannels({
        guildId: "guild_smoke",
        allowedChannels: [],
        cursors: noAllowedCursors,
        fetch: async (path) => fetchMock(path, requestedPaths),
        getCachedGuildTextChannels: () => cachedGuildChannels,
        setCachedGuildTextChannels: (channels) => {
            cachedGuildChannels = channels;
        },
        handleCandidate: async () => undefined,
    });
    assert.deepEqual(noAllowed.channels.map((channel) => channel.id), ["guild_text", "guild_announcement", "thread_allowed", "thread_denied"]);
    assert.deepEqual(cachedGuildChannels?.map((channel) => channel.id), ["guild_text", "guild_announcement"]);
    return { ok: true, requestedPaths, handled, cursors: Object.fromEntries(cursors.entries()), cachedGuildChannels };
}
async function fetchMock(path, requestedPaths) {
    requestedPaths.push(path);
    if (path === "/guilds/guild_smoke/threads/active")
        return activeThreads();
    if (path === "/guilds/guild_smoke/channels")
        return guildChannels();
    return messagesForPath(path);
}
function activeThreads() {
    return {
        threads: [
            { id: "thread_allowed", parent_id: "parent_allowed", type: 11, name: "allowed thread" },
            { id: "thread_denied", parent_id: "parent_denied", type: 11, name: "denied thread" },
        ],
    };
}
function guildChannels() {
    return [
        { id: "guild_text", type: 0, name: "text" },
        { id: "guild_voice", type: 2, name: "voice" },
        { id: "guild_announcement", type: 5, name: "announcements" },
    ];
}
function messagesForPath(path) {
    const table = {
        "/channels/parent_allowed/messages?limit=10": [message("101", "parent_allowed"), message("100", "parent_allowed")],
        "/channels/thread_allowed/messages?limit=10": [message("201", "thread_allowed"), message("200", "thread_allowed")],
        "/channels/parent_allowed/messages?limit=10&after=101": [message("102", "parent_allowed")],
        "/channels/thread_allowed/messages?limit=10&after=201": [message("202", "thread_allowed")],
        "/channels/guild_text/messages?limit=10": [],
        "/channels/guild_announcement/messages?limit=10": [],
        "/channels/thread_denied/messages?limit=10": [],
    };
    return table[path] ?? [];
}
function message(id, channelId) {
    return {
        id,
        channel_id: channelId,
        guild_id: "guild_smoke",
        content: `/codexchat status ${id}`,
        timestamp: new Date(Number(id)).toISOString(),
        author: { id: "user_allowed", bot: false, username: "user_a" },
    };
}
