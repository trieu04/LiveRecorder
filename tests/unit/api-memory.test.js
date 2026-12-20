// pnpm run api on osv sank after a few minutes with the heap full: every ask
// for /sessions (the web on the Mac asks every 4 seconds) read the whole
// journal of every session copied from other machines, all at once.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createReadStream, createWriteStream, linkSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { createZstdCompress } from "node:zlib";
import { readHead } from "../../src/interactions.js";
import { unixFetch } from "../../src/unix-fetch.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const first = JSON.stringify({ type: "connected", ms: 0, roomId: "7000000000000000001", displayName: "Kênh" });
const line = (i) => JSON.stringify({ type: "chat", ms: i * 100, user: { uniqueId: "fan" + i, nickname: "Người xem " + i }, comment: "xin chào " + i });

// A journal of about `mb` megabytes, plain and packed.
async function journal(dir, mb) {
  const rows = [first];
  for (let i = 0, size = 0; size < mb * 1024 * 1024; i++) size += rows[rows.push(line(i)) - 1].length + 1;
  const plain = join(dir, "events.jsonl");
  writeFileSync(plain, rows.join("\n") + "\n");
  await pipeline(createReadStream(plain), createZstdCompress(), createWriteStream(plain + ".zst"));
  return { plain, packed: plain + ".zst", lines: rows.length };
}

test("readHead đọc phần đầu nhật ký thường và nhật ký nén, không đọc hết", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lr-head-"));
  try {
    const { plain } = await journal(dir, 2);
    const head = await readHead(plain, 4096);
    assert.equal(Buffer.byteLength(head), 4096);
    assert.ok(head.startsWith(first + "\n"));
    // Only events.jsonl.zst left: the same bytes, unpacked.
    rmSync(plain);
    assert.equal(await readHead(plain, 4096), head);
    assert.equal(await readHead(join(dir, "none.jsonl")), "");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("api trên máy chính: hỏi /sessions liên tục với nhiều phiên lớn từ máy phụ mà heap không đầy", { timeout: 60000 }, async () => {
  const home = mkdtempSync(join(tmpdir(), "lr-api-mem-"));
  let api;
  try {
    mkdirSync(join(home, ".recorder"), { recursive: true });
    writeFileSync(join(home, ".recorder/node.json"), JSON.stringify({ id: "osv-id", name: "osv", role: "primary" }));
    const source = await journal(home, 3);
    // 40 sessions of 3 MB from fd, half of them packed: 120 MB of journals
    // against a 64 MB heap.
    const ids = [];
    for (let k = 0; k < 40; k++) {
      const id = `chan${k}-2026-12-01T10-00-${String(k).padStart(2, "0")}.000Z-abc${String(k).padStart(3, "0")}`;
      const dir = join(home, ".recorder/archive/fd-id", id);
      mkdirSync(dir, { recursive: true });
      linkSync(k % 2 ? source.packed : source.plain, join(dir, k % 2 ? "events.jsonl.zst" : "events.jsonl"));
      ids.push(id);
    }
    api = spawn(process.execPath, ["--max-old-space-size=64", "src/web.js", "--api"], {
      cwd: root,
      env: { ...process.env, LIVE_RECORDER_HOME: home },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    api.stdout.on("data", (c) => (output += c));
    api.stderr.on("data", (c) => (output += c));
    const socket = join(home, ".recorder/api.sock");
    for (let i = 0; !output.includes("api:"); i++) {
      if (i > 200 || api.exitCode !== null) assert.fail("api không chạy: " + output);
      await new Promise((r) => setTimeout(r, 50));
    }
    // Pages on several Macs ask at the same time, again and again.
    for (let round = 0; round < 4; round++) {
      const answers = await Promise.all(Array.from({ length: 4 }, async () => {
        const response = await unixFetch("unix:" + socket + ":/sessions");
        assert.equal(response.status, 200, output);
        return response.json();
      }));
      for (const { sessions } of answers) {
        assert.equal(sessions.length, 40);
        assert.ok(sessions.every((s) => s.displayName === "Kênh" && s.disk === "archive"));
      }
    }
    // A long journal is sent whole, plain or packed.
    for (const id of ids.slice(0, 2)) {
      const answers = await Promise.all(Array.from({ length: 3 }, async () => {
        const response = await unixFetch("unix:" + socket + ":/data?id=" + id);
        assert.equal(response.status, 200, output);
        return response.json();
      }));
      for (const data of answers) {
        assert.equal(data.rows.length, source.lines);
        assert.deepEqual(data.rows[0], JSON.parse(first));
      }
    }
    assert.equal(api.exitCode, null, output);
  } finally {
    if (api && api.exitCode === null) {
      api.kill("SIGTERM");
      await once(api, "exit");
    }
    rmSync(home, { recursive: true, force: true });
  }
});
