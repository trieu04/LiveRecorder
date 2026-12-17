import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { text } from "node:stream/consumers";
import {
  PACKED,
  RAW,
  compressInteractions,
  interactionsFile,
  readInteractions,
} from "../../src/interactions.js";

function session(content) {
  const dir = mkdtempSync(join(tmpdir(), "lr-pack-"));
  if (content !== undefined) writeFileSync(join(dir, RAW), content);
  return dir;
}

const lines = Array.from({ length: 2000 }, (_, i) =>
  JSON.stringify({ sequence: i + 1, type: "chat", data: { comment: "xin chào " + i } }),
).join("\n") + "\n";

test("packs the archive, removes the plain file and reads back the same text", async () => {
  const dir = session(lines);
  assert.equal(await text(readInteractions(dir)), lines);
  const result = await compressInteractions(dir);
  assert.equal(result.before, Buffer.byteLength(lines));
  assert.ok(result.after < result.before / 5);
  assert.deepEqual(readdirSync(dir), [PACKED]);
  assert.equal(interactionsFile(dir), join(dir, PACKED));
  assert.equal(await text(readInteractions(dir)), lines);
});

test("does nothing without an archive and is safe to repeat", async () => {
  const empty = session();
  assert.equal(await compressInteractions(empty), null);
  assert.equal(interactionsFile(empty), null);
  assert.equal(readInteractions(empty), null);
  const dir = session(lines);
  await compressInteractions(dir);
  assert.equal(await compressInteractions(dir), null);
  assert.equal(await text(readInteractions(dir)), lines);
});

test("prefers the packed file when an interrupted run left both", async () => {
  const dir = session(lines);
  await compressInteractions(dir);
  writeFileSync(join(dir, RAW), lines);
  assert.equal(interactionsFile(dir), join(dir, PACKED));
  await compressInteractions(dir);
  assert.ok(!existsSync(join(dir, RAW)));
  assert.equal(await text(readInteractions(dir)), lines);
});

test("a damaged packed file fails the reader instead of hanging", async () => {
  const dir = session();
  writeFileSync(join(dir, PACKED), "not zstd");
  const rl = createInterface({ input: readInteractions(dir), crlfDelay: Infinity });
  await assert.rejects(async () => {
    for await (const _ of rl);
  });
});
