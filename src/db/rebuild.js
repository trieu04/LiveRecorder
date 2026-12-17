import { rmSync } from "node:fs";
import { requestManager } from "../manager.js";
import { localNode } from "../node.js";
import { dataPath } from "../paths.js";
import { indexSessions } from "../storage.js";
import { ingest, openEvents } from "./events.js";

// pnpm db:rebuild: drop events.sqlite and read every events.jsonl again.
const running = await requestManager("list");
if (!running.unavailable) {
  console.error("Bộ ghi đang chạy và đang dùng database. Dừng bộ ghi trước khi dựng lại.");
  process.exit(1);
}
const file = dataPath("events.sqlite");
for (const suffix of ["", "-wal", "-shm"]) rmSync(file + suffix, { force: true });
const db = openEvents(file);
const { id: nodeId } = localNode();
const sessions = [...indexSessions()];
const started = performance.now();
let lines = 0;
for (const [i, [folder, { dir, disk }]] of sessions.entries()) {
  const { added } = await ingest(db, { nodeId, dir, disk, close: true });
  lines += added;
  process.stdout.write(`\r${i + 1}/${sessions.length} phiên, ${lines} dòng ${folder.slice(0, 40).padEnd(40)}`);
}
db.exec("PRAGMA optimize");
db.close();
console.log(`\nĐã dựng lại ${file} trong ${((performance.now() - started) / 1000).toFixed(1)} giây.`);
