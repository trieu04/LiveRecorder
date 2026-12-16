import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, stat, appendFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findMusic, musicData, parseStart } from "../../src/music.js";

test("Chỉ nhận mốc bắt đầu đoạn nhạc hợp lệ", () => {
  assert.equal(parseStart("0"), 0);
  assert.equal(parseStart("24"), 24);
  for (const value of [null, "", "1", "-12", "12.5", "12s", "1200000000"])
    assert.equal(parseStart(value), null);
});

test("Tách âm thanh, lưu kết quả từng đoạn và thử lại sau lỗi", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "recorder-music-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const video = join(dir, "video.mkv");
  execFileSync("ffmpeg", [
    "-loglevel", "error", "-f", "lavfi", "-i", "sine=duration=15",
    "-c:a", "pcm_s16le", video,
  ]);
  const track = { title: "Test", artist: "Artist" };
  let sample;
  await findMusic(dir, 0, async (wav) => {
    sample = wav;
    assert.ok(Math.abs((await stat(wav)).size / 88200 - 12) < 0.1);
    return track;
  });
  await assert.rejects(stat(sample), { code: "ENOENT" });
  await assert.rejects(findMusic(dir, 12, () => { throw Error("offline"); }), /offline/);
  assert.deepEqual((await musicData(dir)).tracks, { 0: track });
  await findMusic(dir, 12, async (wav) => {
    assert.ok(Math.abs((await stat(wav)).size / 88200 - 3) < 0.1);
    return null;
  });
  assert.deepEqual(await findMusic(dir, 0, assert.fail), track);
  assert.equal(await findMusic(dir, 12, assert.fail), null);
  await appendFile(video, "x");
  assert.deepEqual((await musicData(dir)).tracks, {});
});
