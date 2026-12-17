// Compares SQL totals with the JSONL reader on every recording in the library.
// Recordings are only read; the database goes to a temporary folder.
// Usage: node tests/e2e/check-db.mjs
import assert from "node:assert/strict";
import { createReadStream } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { statsAverage } from "../../src/analysis.js";
import { reduceRecording } from "../../src/channel-stats.js";
import { ingest, openEvents, recordingData } from "../../src/db/events.js";
import { indexSessions } from "../../src/storage.js";

const temp = await mkdtemp(join(tmpdir(), "lr-check-db-"));
const db = openEvents(join(temp, "events.sqlite"));
let lines = 0, checked = 0;
const mismatches = [];
const started = performance.now();
try {
  for (const [folder, { dir, disk }] of indexSessions()) {
    const before = (await stat(join(dir, "events.jsonl")).catch(() => null))?.size;
    if (!before) continue;
    const { id, added } = await ingest(db, { nodeId: "check", dir, disk, close: true });
    lines += added;
    const rows = [];
    const input = createReadStream(join(dir, "events.jsonl"), { end: before - 1 });
    for await (const line of createInterface({ input, crlfDelay: Infinity })) rows.push(line);
    // Still recording: the reader may have seen a half-written last line.
    if ((await stat(join(dir, "events.jsonl"))).size !== before) {
      console.log("Bỏ qua phiên đang ghi", folder);
      continue;
    }
    const expected = reduceRecording(rows);
    const csv = await readFile(join(dir, "stats.csv"), "utf8").catch(() => "");
    Object.assign(expected, csv ? statsAverage(csv) : { averageViewers: null, viewerMs: 0 });
    const actual = recordingData(db, id);
    const people = (map) => [...map].map(([k, p]) => [k, p.events, p.chat, p.likes]).sort();
    try {
      for (const key of ["roomId", "started", "ended", "ms", "counts", "likes", "peakViewers", "lastHearts", "averageViewers", "viewerMs"])
        assert.deepEqual(actual[key], expected[key], key);
      assert.deepEqual(people(actual.people), people(expected.people), "people");
      const gift = (g) => [g.at, g.messageId, g.groupId, g.giftId, g.repeatCount, g.diamondsPerGift, g.userId ?? g.username];
      assert.deepEqual(actual.gifts.map(gift), expected.gifts.map(gift), "gifts");
    } catch (error) {
      mismatches.push(folder + ": " + error.message.split("\n")[0] + " " + JSON.stringify([error.actual, error.expected]).slice(0, 300));
    }
    checked++;
  }
  const seconds = (performance.now() - started) / 1000;
  const size = (await stat(join(temp, "events.sqlite"))).size;
  const count = (sql) => db.get(sql).n;
  console.log(`${checked} phiên, ${lines} dòng, ${seconds.toFixed(1)} giây, ${(size / 1e6).toFixed(0)} MB`);
  console.log(`events ${count("SELECT count(*) AS n FROM events")}, samples ${count("SELECT count(*) AS n FROM samples")}, users ${count("SELECT count(*) AS n FROM users")}, bỏ qua ${count("SELECT sum(skipped_lines) AS n FROM recordings")} dòng lỗi`);
  console.log(`messageId trùng: ${count("SELECT count(*) - count(DISTINCT message_id) AS n FROM events WHERE message_id IS NOT NULL")}`);
  for (const line of mismatches) console.log("LỆCH", line);
  assert.equal(mismatches.length, 0);
  console.log("Khớp toàn bộ.");
} finally {
  db.close();
  await rm(temp, { recursive: true });
}
