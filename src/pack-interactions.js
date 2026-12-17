import { stat } from "node:fs/promises";
import { join } from "node:path";
import { requestManager } from "./manager.js";
import { RAW, compressInteractions } from "./interactions.js";
import { indexSessions } from "./storage.js";

// pnpm interactions:pack: compress interactions.jsonl of finished sessions.
// New sessions are packed when they end; this handles older ones and any
// session whose recorder was killed before it could pack.
const quiet = 10 * 60 * 1000;
const running = await requestManager("list");
const active = new Set((running.jobs ?? []).map((job) => job.dir));
const mb = (bytes) => (bytes / 1e6).toFixed(1) + " MB";
let before = 0,
  after = 0,
  packed = 0,
  skipped = 0;
const started = performance.now();
for (const [folder, { dir }] of indexSessions()) {
  const raw = await stat(join(dir, RAW)).catch(() => null);
  if (!raw) continue;
  // A recorder started outside the manager (pnpm start) is not in the list,
  // but it keeps writing stats samples to events.jsonl every few seconds.
  const events = await stat(join(dir, "events.jsonl")).catch(() => null);
  const touched = Math.max(raw.mtimeMs, events?.mtimeMs ?? 0);
  if (active.has(dir) || Date.now() - touched < quiet) {
    skipped++;
    console.log("Bỏ qua phiên đang ghi " + folder);
    continue;
  }
  try {
    const result = await compressInteractions(dir);
    if (!result) continue;
    before += result.before;
    after += result.after;
    packed++;
    console.log(`${folder}: ${mb(result.before)} → ${mb(result.after)}`);
  } catch (error) {
    console.error(`${folder}: ${error.message}`);
    process.exitCode = 1;
  }
}
const seconds = ((performance.now() - started) / 1000).toFixed(1);
console.log(
  packed
    ? `Đã nén ${packed} phiên: ${mb(before)} → ${mb(after)} (1/${(before / Math.max(after, 1)).toFixed(1)}) trong ${seconds} giây.`
    : "Không có phiên nào cần nén.",
);
if (skipped) console.log(`Bỏ qua ${skipped} phiên đang ghi.`);
