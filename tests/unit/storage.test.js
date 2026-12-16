import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { recordingBytes } from "../../src/storage.js";

test("Count journal, media and nested files without following links", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "recording-size-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "events.jsonl"), "abc");
  assert.equal(await recordingBytes(dir), 3);
  await mkdir(join(dir, "media", "frames"), { recursive: true });
  await writeFile(join(dir, "media", "frames", "frame.jpg"), Buffer.alloc(12));
  await writeFile(join(dir, "video.mkv"), Buffer.alloc(100));
  await writeFile(join(dir, "audio.m4a"), Buffer.alloc(20));
  await symlink(dir, join(dir, "link"));
  assert.equal(await recordingBytes(dir), 135);
});
