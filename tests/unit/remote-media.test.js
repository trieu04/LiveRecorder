import test from "node:test";
import assert from "node:assert/strict";
import { describeFiles, patchMedia, patchSession, regroup } from "../../src/remote-media.js";
import { parsePlaylist } from "../../src/cuts.js";

const files = [
  { name: "events.jsonl", size: 10 },
  { name: "video.mkv", size: 5000 },
  { name: "interactions.jsonl.zst", size: 3 },
  { name: "media/play.m3u8", size: 50 },
  { name: "media/play0.ts", size: 900 },
  { name: "media/frame-000002.jpg", size: 4 },
  { name: "media/frame-000001.jpg", size: 4 },
  { name: "media/preview-202612210300.jpg", size: 4 },
  { name: "media/avatar.jpg", size: 4 },
];

test("A playlist fetched from another machine points at this web", () => {
  const list = parsePlaylist("#EXTM3U\n#EXTINF:2.000,\nplay0.ts\n#EXTINF:1.5,\r\nplay1.ts\r\n", "a-1");
  assert.equal(list.ms, 3500);
  assert.equal(list.target, 2);
  assert.deepEqual(list.lines, ["#EXTINF:2.000,", "/media/a-1/play0.ts", "#EXTINF:1.5,", "/media/a-1/play1.ts"]);
  assert.equal(parsePlaylist(undefined, "a-1").ms, 0);
});

test("The files of the recording machine say what can be played and shown", () => {
  const d = describeFiles(files, { playMs: 2000 });
  assert.equal(d.ready, true);
  assert.equal(d.video, true);
  assert.equal(d.size, 5000);
  assert.deepEqual(d.frames, ["frame-000001.jpg", "frame-000002.jpg", { file: "preview-202612210300.jpg", ms: 202612210300 }]);
  assert.equal(d.thumb, "preview-202612210300.jpg");
  assert.equal(d.avatar, true);
  // Only what the machine can send as it is.
  assert.deepEqual(d.available, ["video.mkv", "events.jsonl"]);
  // A playlist without segments yet cannot be played.
  assert.equal(describeFiles(files, { playMs: 0 }).ready, false);
  // Without previews: the first frame, or the newest while recording.
  const plain = files.filter((f) => !f.name.includes("preview"));
  assert.equal(describeFiles(plain).thumb, "frame-000001.jpg");
  assert.equal(describeFiles(plain, { live: true }).thumb, "frame-000002.jpg");
});

test("A session osv only has a copy of gets the video of the recording machine", () => {
  const d = describeFiles(files, { playMs: 2000 });
  const s = { id: "a-1", disk: "archive", video: false, size: 0, playMs: 0, ms: 9000, quality: "sd" };
  patchSession(s, d);
  assert.deepEqual([s.video, s.size, s.playMs, s.thumb, s.avatar], [true, 5000, 2000, "preview-202612210300.jpg", "/media/a-1/avatar.jpg"]);
  const other = { id: "a-0", video: false, size: 0, playMs: 0, ms: 4000, quality: "none" };
  const group = regroup({ id: "a-0", sources: [other, s], videoIds: [], video: false });
  assert.deepEqual(group.videoIds, ["a-1"]);
  assert.equal(group.video, true);
  assert.equal(group.quality, "sd");
  assert.equal(group.ms, 6000);
  assert.deepEqual([group.thumb, group.thumbId], ["preview-202612210300.jpg", "a-1"]);
  assert.equal(patchSession({ id: "b" }, null).id, "b");
});

test("/data of a session on another machine plays from there", () => {
  const d = { ...describeFiles(files, { playMs: 2000 }), interval: 30 };
  const data = patchMedia({ media: { ready: false, frames: [], interval: 0, busy: false }, available: ["events.jsonl"], rows: [] }, d);
  assert.equal(data.media.ready, true);
  assert.equal(data.media.interval, 30);
  assert.equal(data.media.frames.length, 3);
  assert.deepEqual(data.available, ["events.jsonl", "video.mkv"]);
  assert.equal(patchMedia({ media: {}, available: [] }, describeFiles([]), true).media.busy, true);
});
