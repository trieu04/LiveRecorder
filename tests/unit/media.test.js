import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  readdir,
  readFile,
  writeFile,
  appendFile,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { prepare, parseInterval, parseQuality, selectSource } from "../../src/media.js";

test("Giới hạn khoảng chụp", () => {
  assert.equal(parseInterval(), 30);
  assert.equal(parseInterval("0"), 0);
  for (const value of ["-1", "1.2", "3601", "abc"])
    assert.throws(() => parseInterval(value));
});
for (const interval of [2, 0])
  test("Tệp MKV đang ghi, chu kỳ " + interval, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "recorder-media-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const src = execFileSync("ffmpeg", [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "testsrc2=size=160x90:rate=10:duration=11",
      "-c:v",
      "libx264",
      "-g",
      "10",
      "-f",
      "matroska",
      "pipe:1",
    ]);
    const file = join(dir, "video.mkv");
    const split = Math.floor(src.length * 0.8);
    await writeFile(file, src.subarray(0, split));
    let writing = true;
    await prepare(dir, interval, async () => {
      if (!writing) return false;
      await appendFile(file, src.subarray(split));
      writing = false;
      return true;
    });
    const out = join(dir, "media");
    assert.match(
      await readFile(join(out, "play.m3u8"), "utf8"),
      /#EXT-X-ENDLIST/,
    );
    assert.equal(
      (await readdir(out)).filter((f) => f.endsWith(".jpg")).length,
      interval ? 6 : 0,
    );
  });
import { firstFrameArgs } from "../../src/media.js";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
test("Có ảnh đầu khi video vẫn đang ghi, không ghi đè ở lần chụp định kỳ", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "lr-first-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  assert.deepEqual(firstFrameArgs(dir, 0), []);
  const file = join(dir, "video.mkv");
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=160x90:rate=15:duration=5",
    "-c:v",
    "libx264",
    "-g",
    "15",
    join(dir, "src.mkv"),
  ]);
  const child = spawn(
    "ffmpeg",
    [
      "-v",
      "error",
      "-re",
      "-i",
      join(dir, "src.mkv"),
      "-map",
      "0:v",
      "-c",
      "copy",
      file,
      ...firstFrameArgs(dir, 2),
    ],
    { stdio: "inherit" },
  );
  const done = once(child, "close");
  const out = join(dir, "media");
  const frame = join(out, "frame-000000.jpg");
  for (let i = 0; i < 35; i++) {
    if ((await readdir(out)).includes("frame-000000.jpg")) break;
    await wait(100);
  }
  const first = await readFile(frame);
  assert.equal(child.exitCode, null);
  assert.equal(first.readUInt16BE(), 0xffd8);
  assert.equal((await done)[0], 0);
  await prepare(dir, 2);
  assert.deepEqual(await readFile(frame), first);
  assert.equal(
    (await readdir(out)).filter((f) => f.endsWith(".jpg")).length,
    3,
  );
});

test("Chọn nguồn gốc TikTok theo chất lượng và các mức có sẵn", () => {
  const urls = {
    FULL_HD1: "https://full",
    HD1: "https://hd",
    SD1: "https://sd",
    SD2: "https://low",
  };
  const source = (quality) => selectSource({ flv_pull_url: urls }, quality);
  assert.equal(source(parseQuality()), urls.FULL_HD1);
  assert.equal(source("hd"), urls.HD1);
  assert.equal(source("sd"), urls.SD1);
  assert.equal(source("low"), urls.SD2);
  assert.equal(source("audio"), urls.SD2);
  delete urls.HD1;
  assert.equal(source("hd"), urls.SD1);
  delete urls.SD2;
  assert.equal(source("low"), urls.SD1);
  assert.equal(selectSource({ hls_pull_url: "https://live" }, "sd"), "https://live");
  assert.equal(parseQuality("none"), "none");
  assert.throws(() => parseQuality("invalid"));
});
