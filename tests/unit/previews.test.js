import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { parsePreviewMinutes, previewFrames, watchPreviews } from "../../src/previews.js";

test("Chu kỳ ảnh Chỉ dữ liệu tính bằng phút, 0 tắt", () => {
  assert.equal(parsePreviewMinutes(), 10);
  assert.equal(parsePreviewMinutes("0"), 0);
  assert.equal(parsePreviewMinutes("1440"), 1440);
  for (const bad of ["-1", "1.1", "1441", ""]) assert.throws(() => parsePreviewMinutes(bad));
  assert.equal(watchPreviews({ minutes: 0 }), undefined);
});

const room = uri => ({ status: 2, square_cover_img: {
  uri, url_list: ["https://example.org/" + uri],
} });

test("Ảnh mới đúng mốc dù bỏ lần trùng, thiếu ảnh hoặc tải lỗi", async t => {
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: 100 });
  const controller = new AbortController();
  const saved = [];
  const rooms = [room("a"), {}, room("b"), room("b"), { ...room("c"), status: 4 }];
  await watchPreviews({
    dir: ".", info: room("a"), minutes: 10, started: 100, signal: controller.signal,
    refresh: async () => ({ data: rooms.shift() }),
    save: async (_, file) => {
      if (Date.now() === 1800100) return false;
      saved.push(file);
      return true;
    },
  });
  for (let i = 0; i < 5; i++) {
    t.mock.timers.tick(600000);
    await setImmediate();
  }
  controller.abort();
  assert.equal(rooms.length, 0);
  assert.deepEqual(previewFrames([...saved.reverse(), "thumbnail.jpg", "preview-1.jpg.tmp"]), [
    { file: "preview-000000000000.jpg", ms: 0 },
    { file: "preview-000002400000.jpg", ms: 2400000 },
  ]);
});

test("Không gọi chồng hoặc ghi ảnh sau khi dừng", async t => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const controller = new AbortController();
  const pending = Promise.withResolvers();
  let calls = 0, writes = 0;
  await watchPreviews({
    dir: ".", info: {}, minutes: 1, started: Date.now(), signal: controller.signal,
    refresh: () => { calls++; return pending.promise; },
    save: () => { writes++; },
  });
  t.mock.timers.tick(120000);
  controller.abort();
  pending.resolve(room("a"));
  await setImmediate();
  t.mock.timers.tick(60000);
  assert.equal(calls, 1);
  assert.equal(writes, 0);
});

test("Tổng kết phiên chỉ dữ liệu giữ đúng thời điểm lấy ảnh", async t => {
  const { mkdtemp, mkdir, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { analyze } = await import("../../src/analysis.js");
  const dir = await mkdtemp(join(tmpdir(), "lr-preview-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, "media"));
  const file = "preview-000000610000.jpg";
  await writeFile(join(dir, "media", file), "");
  await writeFile(join(dir, "events.jsonl"), JSON.stringify({
    type: "connected", quality: "none", ms: 0, at: "2026-12-16T00:00:00Z",
  }) + "\n");
  assert.deepEqual((await analyze(dir)).frames, [
    { file, offsetMs: 610000, at: "2026-12-16T00:10:10.000Z" },
  ]);
});

test("Lần đầu chụp từ luồng, các lần sau chỉ dùng ảnh xem trước", async t => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const controller = new AbortController();
  const calls = [];
  const rooms = [room("a"), room("b")];
  await watchPreviews({
    dir: ".", info: room("a"), minutes: 1, started: Date.now(), signal: controller.signal,
    stream: "https://example.org/live.flv",
    refresh: async () => rooms.shift(),
    save: async (_, file, sources) => { calls.push(sources); return true; },
  });
  for (let i = 0; i < 2; i++) {
    t.mock.timers.tick(60000);
    await setImmediate();
  }
  controller.abort();
  // Ảnh "a" cũ không ghi đè khung hình từ luồng; "b" mới thì lưu.
  assert.deepEqual(calls, [
    ["https://example.org/live.flv", "https://example.org/a"],
    ["https://example.org/b"],
  ]);
});
