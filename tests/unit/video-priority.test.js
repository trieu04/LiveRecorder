import test from "node:test";
import assert from "node:assert/strict";
import { applyOp, nodes, openState } from "../../src/db/state.js";
import { Hub, remoteCommands } from "../../src/sync/server.js";

const at = { authority: true, self: "p", from: "p" };

function hub() {
  const db = openState(":memory:");
  db.run(`INSERT INTO nodes (id, name, role, max_jobs, max_video, rev) VALUES
    ('p', 'osv', 'primary', 16, 4, 0), ('s', 'fd', 'secondary', 16, 4, 0)`);
  const h = new Hub({ db, self: { id: "p" }, local: { status: () => ({ jobs: [] }) } });
  h.setReport("s", { jobs: [], local: { defaults: { quality: "best" } } });
  return { db, h };
}

test("kênh có hình vào máy có video_priority nhỏ hơn, kênh dữ liệu theo tải", () => {
  const { db, h } = hub();
  // Same load: the primary wins a tie before priorities are set.
  assert.equal(h.choose({ quality: "720p" }), "p");
  applyOp(db, { entity: "node", key: "p", op: "set", payload: { video_priority: 2 } }, at);
  applyOp(db, { entity: "node", key: "s", op: "set", payload: { video_priority: 1 } }, at);
  assert.equal(nodes(db).find((n) => n.id === "s").video_priority, 1);
  assert.equal(h.choose({ quality: "720p" }), "s");
  // Data only: priority does not count.
  assert.equal(h.choose({ quality: "audio" }), "p");
  // fd full for video: falls back to osv.
  h.setReport("s", { jobs: Array.from({ length: 4 }, (_, i) => ({ name: "k" + i, quality: "720p" })) });
  assert.equal(h.choose({ quality: "720p" }), "p");
  assert.throws(() => applyOp(db, { entity: "node", key: "s", op: "set", payload: { video_priority: 12 } }, at));
});

test("máy phụ báo cài đặt riêng, lệnh từ xa gồm prepare và setLocal", () => {
  const { h } = hub();
  const fd = h.load().find((n) => n.id === "s");
  assert.deepEqual(fd.local, { defaults: { quality: "best" } });
  assert.equal(fd.videoPriority, 1);
  for (const type of ["prepare", "setLocal", "checkSaved"]) assert.ok(remoteCommands.includes(type));
  assert.deepEqual(h.send("s", { type: "prepare", id: "x" }), { queued: true });
  assert.equal(h.take("s")[0].type, "prepare");
});
