import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normalizeChannelNote, readChannelNotes, saveChannelNote } from "../../src/channel-notes.js";

test("Normalize labels and notes", () => {
  assert.deepEqual(
    normalizeChannelNote({ tags: ["  Bán  hàng ", "bán hàng", "", "Game"], note: " Tối thứ 6\r\n" }),
    { tags: ["Bán hàng", "Game"], note: "Tối thứ 6" },
  );
  assert.throws(() => normalizeChannelNote({ tags: "game" }), /Nhãn/);
  assert.throws(() => normalizeChannelNote({ tags: ["x".repeat(33)] }), /32/);
  assert.throws(() => normalizeChannelNote({ tags: Array.from({ length: 13 }, (_, i) => "t" + i) }), /12/);
  assert.throws(() => normalizeChannelNote({ note: "x".repeat(2001) }), /2000/);
});

test("Save, update and clear a channel note", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "channel-notes-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "nested", "notes.json");
  assert.deepEqual(readChannelNotes(file), {});
  saveChannelNote("Shop.A", { tags: ["Bán hàng"], note: "Live tối" }, file);
  saveChannelNote("other", { tags: [], note: "Ghi chú" }, file);
  assert.deepEqual(readChannelNotes(file), {
    "shop.a": { tags: ["Bán hàng"], note: "Live tối" },
    other: { tags: [], note: "Ghi chú" },
  });
  saveChannelNote("shop.a", { tags: [], note: "" }, file);
  assert.deepEqual(Object.keys(readChannelNotes(file)), ["other"]);
  assert.throws(() => saveChannelNote("bad name", {}, file), /Tên kênh/);
});
