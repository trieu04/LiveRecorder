import test from "node:test";
import assert from "node:assert/strict";
import { openState } from "../../src/db/state.js";
import { useStateDb } from "../../src/shared-state.js";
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

test("Save, update and clear a channel note", () => {
  const db = openState(":memory:");
  useStateDb(db);
  assert.deepEqual({ ...readChannelNotes(db) }, {});
  saveChannelNote("Shop.A", { tags: ["Bán hàng"], note: "Live tối" }, db);
  saveChannelNote("other", { tags: [], note: "Ghi chú" }, db);
  assert.deepEqual({ ...readChannelNotes(db) }, {
    "shop.a": { tags: ["Bán hàng"], note: "Live tối" },
    other: { tags: [], note: "Ghi chú" },
  });
  saveChannelNote("shop.a", { tags: ["Bán hàng", "Game"], note: "Live tối" }, db);
  saveChannelNote("shop.a", { tags: ["game"], note: "Live tối" }, db);
  assert.deepEqual(readChannelNotes(db)["shop.a"].tags, ["game"]);
  saveChannelNote("shop.a", { tags: [], note: "" }, db);
  assert.deepEqual(Object.keys(readChannelNotes(db)), ["other"]);
  assert.throws(() => saveChannelNote("bad name", {}, db), /Tên kênh/);
});
