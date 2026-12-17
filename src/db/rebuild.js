import { existsSync, rmSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { createWriteStream } from "node:fs";
import { requestManager } from "../manager.js";
import { localNode } from "../node.js";
import { dataPath } from "../paths.js";
import { archiveSessions, indexSessions } from "../storage.js";
import { systemFile } from "../system-events.js";
import { readPlainOrPacked } from "../interactions.js";
import { ingest, ingestSystem, openEvents } from "./events.js";

// pnpm db:rebuild: drop events.sqlite and read every events.jsonl again. The
// primary also reads what other machines sent to archive/.
const running = await requestManager("list");
if (!running.unavailable) {
  console.error("Bộ ghi đang chạy và đang dùng database. Dừng bộ ghi trước khi dựng lại.");
  process.exit(1);
}
const file = dataPath("events.sqlite");
for (const suffix of ["", "-wal", "-shm"]) rmSync(file + suffix, { force: true });
const db = openEvents(file);
const { id: nodeId, role } = localNode();
const sessions = [...indexSessions()].map(([folder, entry]) => [folder, { ...entry, node: nodeId }]);
if (role === "primary") sessions.push(...archiveSessions());
const started = performance.now();
const scratch = await mkdtemp(join(tmpdir(), "lr-rebuild-"));
let lines = 0;
try {
  for (const [i, [folder, { dir, disk, node }]] of sessions.entries()) {
    let source = dir;
    // A finished archived journal is packed: unpack it next to its summary.
    if (disk === "archive" && !existsSync(join(dir, "events.jsonl"))) {
      source = join(scratch, folder);
      await mkdir(source, { recursive: true });
      const stream = readPlainOrPacked(join(dir, "events.jsonl"));
      if (!stream) continue;
      await pipeline(stream, createWriteStream(join(source, "events.jsonl")));
      await copyFile(join(dir, "summary.json"), join(source, "summary.json")).catch(() => {});
    }
    const { added } = await ingest(db, { nodeId: node, dir: source, disk, close: true });
    if (source !== dir) await rm(source, { recursive: true, force: true });
    lines += added;
    process.stdout.write(`\r${i + 1}/${sessions.length} phiên, ${lines} dòng ${folder.slice(0, 40).padEnd(40)}`);
  }
  ingestSystem(db, nodeId, systemFile());
  for (const node of new Set(sessions.filter(([, e]) => e.disk === "archive").map(([, e]) => e.node)))
    ingestSystem(db, node, dataPath("archive", node, "system-events.jsonl"));
} finally {
  await rm(scratch, { recursive: true, force: true });
}
db.exec("PRAGMA optimize");
db.close();
console.log(`\nĐã dựng lại ${file} trong ${((performance.now() - started) / 1000).toFixed(1)} giây.`);
