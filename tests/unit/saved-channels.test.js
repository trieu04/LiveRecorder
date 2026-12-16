import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readSavedChannels, updateSavedChannels } from "../../src/saved-channels.js";

test("kênh đã lưu nằm ở máy chủ, không trùng và không phân biệt hoa thường", async () => {
  const dir = await mkdtemp(join(tmpdir(), "saved-"));
  const file = join(dir, "saved-channels.json");
  try {
    assert.equal(readSavedChannels(file), null);
    assert.deepEqual(updateSavedChannels({ add: ["Shop.A", "b", "shop.a"] }, file), ["shop.a", "b"]);
    assert.deepEqual(updateSavedChannels({ remove: ["B"] }, file), ["shop.a"]);
    assert.deepEqual(readSavedChannels(file), ["shop.a"]);
    assert.throws(() => updateSavedChannels({ add: ["bad name"] }, file), /Tên kênh/);
    assert.throws(() => updateSavedChannels({ add: "a" }, file), /không hợp lệ/);
    assert.deepEqual(readSavedChannels(file), ["shop.a"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
