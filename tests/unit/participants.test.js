import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { journal, analyze } from "../../src/analysis.js";

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "lr-interactions-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const read = (f) => readFileSync(join(dir, f), "utf8");
  return {
    dir,
    log: journal(dir),
    json: (f) => JSON.parse(read(f)),
    lines: (f) => read(f).trim().split("\n").map(JSON.parse),
  };
}
test("V3 retains participant and interaction details, including precise IDs", async (t) => {
  const { dir, log, json, lines } = fixture(t);
  const user = {
    id: "9999999999999999999",
    displayId: "example",
    nickname: "Same",
    avatarThumb: { urlList: ["https://example.org/a"] },
    followInfo: { followerCount: "25", followingCount: "0" },
    badgeList: [{ display: true }],
    payGrade: { level: 7 },
    extra: { futureField: 42n },
  };
  log("connected", { roomId: "77", sessionId: "skip" });
  log("chat", {
    common: { msgId: "8888888888888888888", createTime: "1770000000123" },
    user,
    content: "Xin chào\n<abc>",
    contentLanguage: "vi",
    userIdentity: { isModeratorOfAnchor: true },
    signature: "skip",
  });
  log("like", {
    user: { id: user.id, displayId: "renamed" },
    count: 12,
    total: "91",
  });
  log("gift", {
    user: { id: "2", nickname: "Same" },
    gift: { id: "31", name: "Rose", diamondCount: 1 },
    repeatCount: 3,
    toUser: { id: "1" },
  });
  log("questionNew", { data: { questionId: "4", user, content: "Bài gì?" } });
  log("roomUser", { total: "32", totalUser: "120", popularity: "230" });
  const summary = await analyze(dir);
  const rows = lines("events.jsonl");
  assert.equal(rows[1].userId, user.id);
  assert.equal(rows[1].username, "example");
  assert.equal(rows[1].comment, "Xin chào\n<abc>");
  assert.equal(rows[1].sourceAt, new Date(1770000000123).toISOString());
  assert.equal(rows[1].profile.avatarUrl, "https://example.org/a");
  assert.equal(rows[1].profile.moderator, true);
  assert.equal(rows[1].profile.following, "0");
  assert.equal(rows[1].profile.giftLevel, 7);
  assert.equal(rows[3].gift, "Rose");
  assert.equal(rows[3].diamondsPerGift, 1);
  assert.equal(rows[4].comment, "Bài gì?");
  assert.equal(rows[5].totalUser, "120");
  const raw = lines("interactions.jsonl");
  assert.equal(raw.length, 4);
  assert.equal(raw[0].data.signature, undefined);
  assert.deepEqual(raw[0].data.user.avatarThumb, user.avatarThumb);
  assert.equal(raw[0].data.user.extra.futureField, "42");
  assert.equal(raw[0].sequence, rows[1].sequence);
  assert.equal(raw[0].roomId, "77");
  const people = json("participants.json");
  assert.equal(summary.participantCount, 2);
  assert.equal(people[0].interactions, 3);
  assert.equal(people[0].observedLikes, 12);
  assert.equal(people[0].profile.moderator, true);
});
test("Do not merge anonymous viewers by nickname; keep legacy messages", async (t) => {
  const { dir, log, lines, json } = fixture(t);
  log("member", { user: { id: "0", nickname: "Anonymous" } });
  log("chat", { user: { userId: 123n, uniqueId: "old" }, comment: "ok" });
  log("social", { user: { nickname: "Anonymous" } });
  await analyze(dir);
  const people = json("participants.json");
  assert.equal(people.length, 1);
  assert.equal(people[0].userId, "123");
  assert.equal(lines("events.jsonl")[1].comment, "ok");
});
