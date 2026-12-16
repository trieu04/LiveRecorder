import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { journal, analyze } from "../../src/analysis.js";

test("Phân biệt lượt tim và sự kiện, giữ số 0 và khoảng mất dữ liệu", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "live-test-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const log = journal(dir);
  log("roomUser", { viewerCount: 0 });
  log("roomUser", { viewerCount: 15 });
  log("like", { likeCount: 3, totalLikeCount: 500 });
  log("chat", { comment: "Xin\nchào", user: { userId: 123n } });
  log("disconnected");
  appendFileSync(
    join(dir, "events.jsonl"),
    '{"type":"gift","ms":60000,"repeatCount":3}\n',
  );
  const result = await analyze(dir);
  assert.equal(result.peakViewers, 15);
  assert.equal(result.lastTotalHearts, 500);
  assert.equal(result.observedLikes, 3);
  assert.equal(result.events.like, 1);
  assert.equal(result.events.chat, 1);
  assert.equal(result.events.gift, 1);
  assert.match(
    readFileSync(join(dir, "stats.csv"), "utf8"),
    /\n[^,]+Z,\d+,0,\n.*\n.*\n[^,]+Z,\d+,,\n$/,
  );
  assert.match(
    readFileSync(join(dir, "minutes.csv"), "utf8"),
    /\n[^,]+Z,1,,,0,/,
  );
});

test("Webcast v3 phân biệt total của roomUser và like, bỏ số 0 tạm khi kết nối", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "live-v3-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const log = journal(dir);
  log("connected", { viewerCount: 121, totalLikeCount: 0 });
  log("roomUser", { total: "120" });
  log("like", { count: 15, total: "4096" });
  log("roomUser", { total: "123" });
  log("like", { count: 2, total: "4098" });
  const output = t.mock.method(console, "log", () => {});
  log("sample");
  assert.equal(output.mock.callCount(), 0);
  const rows = readFileSync(join(dir, "events.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map(JSON.parse);
  assert.deepEqual(
    rows.map((e) => e.hearts),
    [null, null, 4096, 4096, 4098, 4098],
  );
  assert.equal(rows[2].likes, 15);
  assert.equal(rows[5].viewers, 123);
  assert.match(readFileSync(join(dir, "stats.csv"), "utf8"), /,120,4096\n/);
  const summary = await analyze(dir);
  assert.equal(summary.lastTotalHearts, 4098);
  assert.equal(summary.observedLikes, 17);
  assert.equal(summary.events.like, 2);
});
test("Phiên cũ thiếu dữ liệu tim không quy thành 0", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "live-legacy-"));
  t.after(() => rmSync(dir, { recursive: true }));
  appendFileSync(
    join(dir, "events.jsonl"),
    '{"type":"connected","ms":1,"hearts":0}\n{"type":"like","ms":100,"hearts":0}\n',
  );
  const s = await analyze(dir);
  assert.equal(s.lastTotalHearts, null);
  assert.equal(s.observedLikes, null);
  assert.equal(s.events.like, 1);
});
test("Mốc thời gian tuyệt đối và phút qua nửa đêm Việt Nam", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "lr-clock-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const rows = [
    { type: "videoStart", ms: 0, at: "2026-12-14T16:59:59.100Z" },
    { type: "roomUser", ms: 1500, at: "2026-12-14T17:00:00.600Z", viewers: 20 },
  ];
  appendFileSync(
    join(dir, "events.jsonl"),
    rows.map((e) => JSON.stringify(e)).join("\n") + "\n",
  );
  const s = await analyze(dir);
  assert.equal(s.startedAt, rows[0].at);
  assert.equal(s.peakViewersAt, rows[1].at);
  assert.match(
    readFileSync(join(dir, "minutes.csv"), "utf8"),
    /2026-12-14T17:00:00.000Z,1,20/,
  );
  assert.match(
    readFileSync(join(dir, "stats.csv"), "utf8"),
    /2026-12-14T17:00:00.600Z,1500,20/,
  );
});
