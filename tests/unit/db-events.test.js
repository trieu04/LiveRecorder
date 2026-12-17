import test from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { channelOf, deleteRecording, ingest, liveTotals, openEvents, recordingData } from "../../src/db/events.js";
import { reduceRecording } from "../../src/channel-stats.js";
import { statsAverage } from "../../src/analysis.js";

const row = (ms, type, extra = {}) =>
  JSON.stringify({ ms, at: new Date(Date.UTC(2026, 11, 1, 13) + ms).toISOString(), type, viewers: null, hearts: null, ...extra }) + "\n";
const user = { userId: "9007199254740993", username: "Fan", nickname: "Fan", profile: { avatarUrl: "https://x/a", followers: "1234", moderator: true } };

function session(t) {
  const root = mkdtempSync(join(tmpdir(), "db-events-"));
  t.after(() => rmSync(root, { recursive: true }));
  const dir = join(root, "host.x-2026-12-01T13-00-00.000Z-abc123");
  mkdirSync(dir);
  return dir;
}

test("Nạp từng phần tới dòng hoàn chỉnh cuối cùng, khớp reduceRecording", async (t) => {
  const dir = session(t);
  const file = join(dir, "events.jsonl");
  const db = openEvents(":memory:");
  t.after(() => db.close());
  writeFileSync(file,
    row(0, "start", { quality: "none" }) +
    row(10, "connected", { roomId: "77", viewers: 10, hearts: 5 }) +
    row(1000, "chat", { ...user, comment: "Xin chào cả nhà", messageId: "m1", viewers: 10 }) +
    row(2000, "gift", { ...user, giftId: "5655", gift: "Rose", diamondsPerGift: 1, groupId: "g", repeatCount: 3, messageId: "m2" }) +
    "{bad json}\n" +
    row(3000, "like", { ...user, likes: 7, viewers: 10, hearts: 12 }).slice(0, 20));
  let result = await ingest(db, { nodeId: "n1", dir });
  assert.equal(result.added, 5);
  let rec = db.get("SELECT * FROM recordings WHERE id = ?", result.id);
  assert.equal(rec.ingested_lines, 5);
  assert.equal(rec.skipped_lines, 1);
  assert.equal(rec.channel, "host.x");
  assert.equal(rec.room_id, "77");

  // The rest of the half-written line arrives later.
  appendFileSync(file, row(3000, "like", { ...user, likes: 7, viewers: 10, hearts: 12 }).slice(20) +
    row(5000, "roomUser", { viewers: 30, hearts: 12, totalUser: 99, popularity: "5" }) +
    row(9000, "sample", { viewers: 30, hearts: 12 }));
  result = await ingest(db, { nodeId: "n1", dir });
  assert.equal(result.added, 3);
  // Nothing new: no duplicate rows.
  assert.equal((await ingest(db, { nodeId: "n1", dir })).added, 0);

  const lines = readFileSync(file, "utf8").split("\n");
  const expected = reduceRecording(lines);
  const csv = "at,ms,viewers,totalHearts\n" + lines.filter(Boolean).flatMap((l) => {
    try {
      const r = JSON.parse(l);
      return ["connected", "roomUser", "like", "disconnected", "sample"].includes(r.type)
        ? [[r.at, r.ms, r.viewers ?? "", r.hearts ?? ""].join(",")] : [];
    } catch {
      return [];
    }
  }).join("\n");
  const actual = recordingData(db, result.id);
  for (const key of ["roomId", "started", "ended", "ms", "counts", "likes", "peakViewers", "lastHearts"])
    assert.deepEqual(actual[key], expected[key], key);
  assert.deepEqual(
    { averageViewers: actual.averageViewers, viewerMs: actual.viewerMs }, statsAverage(csv));
  assert.deepEqual([...actual.people.keys()], [...expected.people.keys()]);
  const [person] = actual.people.values();
  assert.deepEqual([person.events, person.chat, person.likes], [3, 1, 7]);
  assert.equal(actual.gifts[0].userId, "9007199254740993");
  assert.equal(actual.gifts[0].repeatCount, 3);

  const fan = db.get("SELECT * FROM users");
  assert.equal(JSON.parse(fan.profile).followers, 1234);
  const chat = db.get("SELECT extra FROM events WHERE text IS NOT NULL");
  assert.deepEqual(JSON.parse(chat.extra), { profile: { moderator: true } });
  const sample = db.get("SELECT * FROM samples WHERE total_user IS NOT NULL");
  assert.deepEqual([sample.total_user, sample.popularity], [99, 5]);

  // Search ignores accents and case.
  const hit = db.all("SELECT rowid FROM events_fts WHERE events_fts MATCH ?", "xin chao");
  assert.equal(hit.length, 1);
  deleteRecording(db, "n1", "host.x-2026-12-01T13-00-00.000Z-abc123");
  assert.equal(db.get("SELECT count(*) AS n FROM events").n, 0);
  assert.equal(db.get("SELECT count(*) AS n FROM samples").n, 0);
  assert.equal(db.all("SELECT rowid FROM events_fts WHERE events_fts MATCH ?", "chao").length, 0);
});

test("Tệp ngắn đi thì nạp lại từ đầu, đóng phiên lưu summary", async (t) => {
  const dir = session(t);
  const file = join(dir, "events.jsonl");
  const db = openEvents(":memory:");
  t.after(() => db.close());
  writeFileSync(file, row(0, "start") + row(10, "chat", { ...user, comment: "a" }) + row(20, "chat", { ...user, comment: "b" }));
  await ingest(db, { nodeId: "n1", dir });
  writeFileSync(file, row(0, "start") + row(10, "chat", { ...user, comment: "c" }));
  writeFileSync(join(dir, "summary.json"), '{"peakViewers":3}');
  const { id } = await ingest(db, { nodeId: "n1", dir, close: true });
  assert.deepEqual(db.all("SELECT text FROM events WHERE text IS NOT NULL").map((r) => r.text), ["c"]);
  const rec = db.get("SELECT closed, summary FROM recordings WHERE id = ?", id);
  assert.deepEqual([rec.closed, JSON.parse(rec.summary).peakViewers], [1, 3]);
  assert.equal(db.get("SELECT count(*) AS n FROM recordings").n, 1);
});

test("Tổng bình luận và xu của một phiên live đếm trùng một lần", async (t) => {
  const first = session(t);
  const second = join(first, "..", "host.x-2026-12-01T13-30-00.000Z-def456");
  mkdirSync(second);
  const db = openEvents(":memory:");
  t.after(() => db.close());
  const rose = { ...user, giftId: "5655", gift: "Rose", diamondsPerGift: 1, groupId: "g" };
  writeFileSync(join(first, "events.jsonl"),
    row(0, "connected", { roomId: "77" }) +
    row(1000, "chat", { ...user, comment: "a", messageId: "m1" }) +
    row(2000, "chat", { ...user, comment: "b" }) +
    row(3000, "gift", { ...rose, repeatCount: 2, messageId: "g1" }) +
    row(4000, "gift", { ...rose, repeatCount: 5, messageId: "g2" }));
  // The second recording of the same room saw m1 again.
  writeFileSync(join(second, "events.jsonl"),
    row(0, "connected", { roomId: "77" }) +
    row(1000, "chat", { ...user, comment: "a", messageId: "m1" }) +
    row(2000, "chat", { ...user, comment: "c", messageId: "m3" }) +
    row(3000, "gift", { ...user, giftId: "999999", gift: "Lạ", repeatCount: 1, messageId: "g3" }));
  const a = (await ingest(db, { nodeId: "n1", dir: first })).id;
  const b = (await ingest(db, { nodeId: "n1", dir: second })).id;
  assert.deepEqual(liveTotals(db, [a]), { chat: 2, coins: 5, unknownCoins: 0 });
  assert.deepEqual(liveTotals(db, [a, b]), { chat: 3, coins: 5, unknownCoins: 1 });
});

test("Tên kênh lấy từ tên thư mục phiên", () => {
  assert.equal(channelOf("Some.User_1-2026-12-14T01-02-03.456Z-AbC123"), "some.user_1");
});

test("Web và recorder cùng nạp một phiên không chèn trùng", async (t) => {
  const dir = session(t);
  const lines = Array.from({ length: 2600 }, (_, i) =>
    row(i * 10, i % 2 ? "chat" : "sample", { ...user, comment: "dòng " + i, messageId: "m" + i })).join("");
  writeFileSync(join(dir, "events.jsonl"), lines);
  const file = join(dir, "..", "events.sqlite");
  const web = openEvents(file);
  const recorder = openEvents(file);
  t.after(() => (web.close(), recorder.close()));
  await Promise.all([
    ingest(web, { nodeId: "n1", dir }),
    ingest(recorder, { nodeId: "n1", dir, close: true }),
  ]);
  assert.equal(web.get("SELECT count(*) AS n FROM events").n, 1300);
  assert.equal(web.get("SELECT count(*) AS n FROM samples").n, 1300);
  const rec = web.get("SELECT ingested_lines, closed FROM recordings");
  assert.deepEqual([rec.ingested_lines, rec.closed], [2600, 1]);
});
