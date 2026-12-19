import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { channelStats, coverage, hoursCovered, marketStats, reduceRecording } from "../../src/channel-stats.js";
import { openEvents } from "../../src/db/events.js";

const at = (iso, ms, type, extra = {}) =>
  JSON.stringify({ at: iso, ms, type, viewers: null, hearts: null, ...extra });

function recording(root, id, lines, csv = "at,ms,viewers,totalHearts\n") {
  const dir = join(root, id);
  mkdirSync(dir);
  writeFileSync(join(dir, "events.jsonl"), lines.join("\n") + "\n");
  writeFileSync(join(dir, "stats.csv"), csv);
  return [id, { dir }];
}

test("Gộp lần ghi cùng phòng thành một phiên, tính quà và người quay lại", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "channel-stats-"));
  t.after(() => rmSync(root, { recursive: true }));
  const gift = (iso, ms, extra) => at(iso, ms, "gift", {
    userId: "1", username: "fan", nickname: "Fan", giftId: "5655", gift: "Rose",
    diamondsPerGift: 1, groupId: "g1", ...extra,
  });
  const index = new Map([
    recording(root, "host-2026-12-01T13-00-00.000Z-a", [
      at("2026-12-01T13:00:00.000Z", 0, "connected", { roomId: "77", viewers: 10 }),
      at("2026-12-01T13:00:01.000Z", 1000, "chat", { userId: "1", username: "fan", viewers: 12 }),
      // The next recording of this room receives the same message again.
      at("2026-12-01T13:29:00.000Z", 1740000, "chat", { userId: "2", username: "other", messageId: "c1" }),
      // A combo reports growing counts; only the final count is priced.
      gift("2026-12-01T13:00:02.000Z", 2000, { repeatCount: 1, messageId: "m1" }),
      gift("2026-12-01T13:00:03.000Z", 3000, { repeatCount: 5, messageId: "m2" }),
      at("2026-12-01T13:30:00.000Z", 1800000, "sample"),
    ], "at,ms,viewers,totalHearts\nx,0,10,\nx,1800000,20,\n"),
    // Reconnect to the same room: joins the first live.
    recording(root, "host-2026-12-01T13-31-00.000Z-b", [
      at("2026-12-01T13:31:00.000Z", 0, "connected", { roomId: "77" }),
      at("2026-12-01T13:31:01.000Z", 1000, "chat", { userId: "2", username: "other", messageId: "c1" }),
      at("2026-12-01T13:31:05.000Z", 5000, "like", { userId: "2", username: "other", likes: 7, viewers: 30 }),
      at("2026-12-01T14:10:00.000Z", 2340000, "sample"),
    ]),
    recording(root, "host-2026-12-03T13-00-00.000Z-c", [
      at("2026-12-03T13:00:00.000Z", 0, "connected", { roomId: "88" }),
      at("2026-12-03T13:00:01.000Z", 1000, "chat", { userId: "1", username: "fan" }),
      gift("2026-12-03T13:00:02.000Z", 2000, { repeatCount: 1, messageId: "m3", groupId: "g2", giftId: "x", gift: "Mystery", diamondsPerGift: 0 }),
    ]),
    recording(root, "hostess-2026-12-01T13-00-00.000Z-d", [
      at("2026-12-01T13:00:00.000Z", 0, "connected", { roomId: "99" }),
    ]),
  ]);
  const db = openEvents(":memory:");
  t.after(() => db.close());
  const options = { db, nodeId: "n1" };
  const stats = await channelStats("Host", index, options);
  assert.equal(stats.totals.lives, 2);
  assert.equal(stats.totals.recordings, 3);
  const [first, second] = stats.lives;
  assert.deepEqual(first.ids, ["host-2026-12-01T13-00-00.000Z-a", "host-2026-12-01T13-31-00.000Z-b"]);
  assert.equal(first.peakViewers, 30);
  // Samples come from events.jsonl: b saw 30 viewers for 39 minutes.
  assert.equal(first.averageViewers, 21);
  assert.equal(first.counts.chat, 2);
  assert.equal(first.coins, 5);
  assert.equal(first.likes, 7);
  assert.equal(first.people, 2);
  assert.equal(second.unknown, 1);
  assert.equal(stats.totals.returning, 1);
  assert.equal(stats.topGifters[0].username, "fan");
  assert.equal(stats.topGifters[0].coins, 5);
  assert.equal(stats.topGifters[0].lives, 2);
  assert.equal(stats.topGifts[0].name, "Rose");
  // 13:00–14:10 UTC is 20:00–21:10 in Vietnam.
  assert.equal(stats.hours[20], 2);
  assert.equal(stats.hours[21], 1);
  const recent = await channelStats("host", index, { ...options, days: 1 });
  assert.equal(recent.totals.lives, 0);

  // A LIVE check saw "host" on air on 12-05 while nothing recorded it, and
  // "seen" on air with no recording at all.
  const check = (channel, iso, live) => db.run(`INSERT INTO system_events (node_id, seq, at, type, channel, data)
    VALUES ('n1', (SELECT count(*) + 1 FROM system_events), ?, 'check', ?, ?)`, Date.parse(iso), channel, JSON.stringify({ live }));
  check("host", "2026-12-01T12:45:00.000Z", true);
  check("host", "2026-12-05T13:00:00.000Z", true);
  check("seen", "2026-12-05T13:00:00.000Z", true);
  check("quiet", "2026-12-05T13:00:00.000Z", false);
  const market = await marketStats(index, { ...options, now: Date.parse("2026-12-06T00:00:00.000Z") });
  const byName = new Map(market.channels.map((r) => [r.channel, r]));
  assert.deepEqual([...byName.keys()].sort(), ["host", "hostess", "seen"]);
  const host = byName.get("host");
  assert.equal(host.lives, 2);
  assert.equal(host.coins, 5);
  assert.equal(host.coinsPerHour, 5 / (host.ms / 3600000));
  assert.equal(host.returningRate, 1 / 2);
  assert.deepEqual(host.trend.map((l) => l.averageViewers), [21, null]);
  assert.deepEqual({ ...host.coverage, from: undefined, lastMissed: undefined },
    { recorded: 2, missed: 1, from: undefined, lastMissed: undefined });
  assert.equal(byName.get("seen").lives, 0);
  assert.equal(byName.get("seen").coverage.missed, 1);
  assert.equal(byName.get("hostess").coverage, null);
});

test("Độ phủ gộp các lần thấy LIVE liền nhau thành một phiên bị lỡ", () => {
  const min = 60000;
  const lives = [{ started: 100 * min, ended: 160 * min }];
  const checks = [
    { at: 0, live: false },
    // Just before the recording started: the same live.
    { at: 90 * min, live: true },
    { at: 300 * min, live: true },
    { at: 320 * min, live: true },
    { at: 500 * min, live: true },
  ];
  assert.deepEqual(coverage(lives, checks, 0, 1000 * min), { recorded: 1, missed: 2, from: 0, lastMissed: 500 * min });
  // Lives before the first check are not counted.
  assert.equal(coverage(lives, [{ at: 200 * min, live: false }], 0, 1000 * min), null);
  assert.equal(coverage(lives, [], 0, 1000 * min), null);
});

test("Bỏ qua dòng hỏng và giữ tổng tim cuối", () => {
  const data = reduceRecording([
    at("2026-12-01T00:00:00.000Z", 0, "connected", { roomId: "1", hearts: 10 }),
    "{broken",
    at("2026-12-01T00:01:00.000Z", 60000, "like", { likes: 3, hearts: 13, username: "a" }),
  ]);
  assert.equal(data.roomId, "1");
  assert.equal(data.lastHearts, 13);
  assert.equal(data.counts.like, 1);
  assert.equal(data.people.get("name:a").likes, 3);
});

test("Khung giờ qua nửa đêm theo giờ Việt Nam", () => {
  const hours = hoursCovered(Date.parse("2026-12-01T16:30:00Z"), Date.parse("2026-12-01T17:10:00Z"));
  assert.deepEqual([...hours], [23, 0]);
});
