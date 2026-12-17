import test from "node:test";
import assert from "node:assert/strict";
import { applyChanges, openState } from "../../src/db/state.js";
import { useStateDb } from "../../src/shared-state.js";
import { readRecordingSettings, saveRecordingSettings } from "../../src/recording-settings.js";

test("máy của kênh được lưu, giữ nguyên khi không gửi, xóa khi chọn tự động", () => {
  const db = openState(":memory:");
  useStateDb(db);
  const save = (config) => saveRecordingSettings({ channels: { a: { quality: "none", previewMinutes: 5, ...config } } }, false, db);
  save({ node: "mac" });
  assert.equal(readRecordingSettings(db).channels.a.node, "mac");
  // Quick start and plan edits send no node.
  save({ previewMinutes: 10 });
  assert.deepEqual(readRecordingSettings(db).channels.a, { quality: "none", adaptive: false, previewMinutes: 10, node: "mac" });
  save({ node: "auto" });
  assert.equal(readRecordingSettings(db).channels.a.node, undefined);
  assert.throws(() => save({ node: "x y" }), /Máy/);
});

test("dòng cấu hình từ máy chạy bản cũ không có cột node thì giữ máy đã lưu", () => {
  const db = openState(":memory:");
  useStateDb(db);
  saveRecordingSettings({ channels: { a: { quality: "none", previewMinutes: 5, node: "mac" } } }, false, db);
  // On a secondary the edit waits in the outbox; the primary has answered it.
  db.run("DELETE FROM outbox");
  applyChanges(db, { rev: 99, changes: { channel_settings: [
    { name: "a", quality: "audio", adaptive: 0, interval: null, preview_minutes: null, rev: 99 },
  ] } });
  assert.deepEqual(readRecordingSettings(db).channels.a, { quality: "audio", adaptive: false, node: "mac" });
});
