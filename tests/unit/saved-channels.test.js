import test from "node:test";
import assert from "node:assert/strict";
import { openState } from "../../src/db/state.js";
import { readPinnedChannels, readSavedChannels, updatePinnedChannels, updateSavedChannels } from "../../src/saved-channels.js";
import { useStateDb } from "../../src/shared-state.js";


test("kênh đã lưu nằm ở máy chủ, không trùng và không phân biệt hoa thường", () => {
  const db = openState(":memory:");
  useStateDb(db);
  assert.equal(readSavedChannels(db), null);
  assert.deepEqual(updateSavedChannels({ add: ["Shop.A", "b", "shop.a"] }, db), ["shop.a", "b"]);
  assert.deepEqual(updateSavedChannels({ remove: ["B"] }, db), ["shop.a"]);
  assert.deepEqual(readSavedChannels(db), ["shop.a"]);
  assert.throws(() => updateSavedChannels({ add: ["bad name"] }, db), /Tên kênh/);
  assert.throws(() => updateSavedChannels({ add: "a" }, db), /không hợp lệ/);
  assert.deepEqual(readSavedChannels(db), ["shop.a"]);
  assert.deepEqual(updateSavedChannels({ add: ["b"] }, db), ["shop.a", "b"]);
});

test("ghim kênh dùng chung, giữ thứ tự ghim", () => {
  const db = openState(":memory:");
  useStateDb(db);
  assert.deepEqual(readPinnedChannels(db), []);
  assert.deepEqual(updatePinnedChannels({ add: ["Zed", "alpha"] }, db), ["zed", "alpha"]);
  assert.deepEqual(updatePinnedChannels({ remove: ["zed"] }, db), ["alpha"]);
  assert.throws(() => updatePinnedChannels({ add: ["../x"] }, db), /Tên kênh/);
});
