import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lives, connectionInfo, continuous, playlist } from "../../src/cuts.js";

test("One live per user and exact room, across disks and recording gaps", () => {
  const a = {
    id: "abc-2026-01",
    roomId: "7719136008813546261",
    size: 100,
    video: true,
    ms: 4000,
    playMs: 3000,
  };
  const b = { ...a, id: "ABC-2026-02", disk: "other", status: "live" };
  const grouped = lives([b, a], new Set([b.id]));
  assert.equal(grouped.length, 1);
  assert.deepEqual(grouped[0].sources, [a, b]);
  assert.equal(grouped[0].ms, 6000);
  assert.equal(grouped[0].activeId, b.id);
  for (const other of [
    { ...b, id: "different-2026-02" },
    { ...b, roomId: "7719136008813546262" },
    { ...b, roomId: null },
  ])
    assert.equal(lives([a, other], new Set()).length, 2);
});
test("A resumed room stays together before video starts and across capture modes", () => {
  const first = {
    id: "abc-2026-01", roomId: "123", quality: "none", status: "saved",
    video: false, size: 0, totalSize: 4, ms: 5000,
  };
  const second = { ...first, id: "abc-2026-02", status: "live" };
  const third = { ...second, id: "abc-2026-03", quality: "best", status: "connecting", ms: 0 };
  for (const current of [second, third, { ...third, video: true }]) {
    const groups = lives([current, first], new Set([current.id]));
    assert.equal(groups.length, 1);
    assert.equal(groups[0].id, first.id);
    assert.equal(groups[0].activeId, current.id);
    assert.equal(groups[0].status, current.status);
    assert.deepEqual(groups[0].videoIds, []);
    assert.deepEqual(groups[0].sources, [first, current]);
  }
  const video = { ...third, video: true, size: 10, totalSize: 15, playMs: 3000 };
  const [group] = lives([video, first, second], new Set([third.id]));
  assert.equal(group.quality, "best");
  assert.equal(group.video, true);
  assert.deepEqual(group.videoIds, [third.id]);
  assert.equal(group.ms, 13000);
  assert.equal(group.size, 10);
  assert.equal(group.totalSize, 23);
  assert.equal(lives([first, { ...second, roomId: null }], new Set()).length, 2);
});
test("Keep exact room ID and reject lossy numeric metadata", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "lr-room-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const roomId of [
    "7719136008813546261",
    Number("7719136008813546261"),
    null,
  ]) {
    await writeFile(
      join(dir, "events.jsonl"),
      JSON.stringify({ type: "connected", roomId, displayName: "Mây 🎵" }) + "\n",
    );
    const info = await connectionInfo(dir);
    assert.equal(info.displayName, "Mây 🎵");
    assert.equal(
      info.roomId,
      typeof roomId === "string" ? roomId : null,
    );
  }
});
test("HLS joins each source with an explicit clock reset and no inserted silence", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "lr-hls-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, "media"));
  await writeFile(
    join(dir, "media", "play.m3u8"),
    "#EXTM3U\n#EXTINF:3.123000,\nplay0.ts\n#EXT-X-ENDLIST\n",
  );
  const parts = await Promise.all(["a", "b"].map((id) => playlist(dir, id)));
  assert.equal(parts[0].ms, 3123);
  assert.match(
    continuous(parts, false),
    /a\/play0.ts\n#EXT-X-DISCONTINUITY\n#EXTINF:3.123000,\n\/media\/b\/play0.ts\n#EXT-X-ENDLIST/,
  );
  assert.doesNotMatch(continuous(parts, true), /ENDLIST/);
});
