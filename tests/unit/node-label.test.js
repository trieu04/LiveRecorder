import test from "node:test";
import assert from "node:assert/strict";
import { applyOp, changesSince, defaultLabel, nodeBadge, nodes, openState } from "../../src/db/state.js";

const at = { authority: true, self: "p", from: "p" };

test("nhãn và màu máy được lưu, kiểm tra và đồng bộ", () => {
  const db = openState(":memory:");
  db.run("INSERT INTO nodes (id, name, role, rev) VALUES ('p', 'osv', 'primary', 0), ('s', 'fd', 'secondary', 0)");
  applyOp(db, { entity: "node", key: "s", op: "set", payload: { label: "fd", color: "teal" } }, at);
  const fd = nodes(db).find((n) => n.id === "s");
  assert.equal(fd.label, "FD");
  assert.equal(fd.color, "teal");
  // The label travels to other machines with the node row.
  assert.equal(changesSince(db, 0).changes.nodes[0].label, "FD");
});

test("nhãn sai hoặc màu lạ bị từ chối, rỗng thì về mặc định", () => {
  const db = openState(":memory:");
  db.run("INSERT INTO nodes (id, name, role, rev) VALUES ('s', 'Mac mini', 'secondary', 0)");
  assert.throws(() => applyOp(db, { entity: "node", key: "s", op: "set", payload: { label: "x" } }, at), /2–4/);
  assert.throws(() => applyOp(db, { entity: "node", key: "s", op: "set", payload: { label: "ABCDE" } }, at), /2–4/);
  assert.throws(() => applyOp(db, { entity: "node", key: "s", op: "set", payload: { color: "pink" } }, at), /Màu/);
  applyOp(db, { entity: "node", key: "s", op: "set", payload: { label: "" } }, at);
  const row = nodes(db)[0];
  assert.equal(row.label, null);
  assert.deepEqual(nodeBadge(row, 1), { label: "MAC", color: "teal" });
  assert.equal(defaultLabel("osv"), "OSV");
  assert.equal(defaultLabel("ổ"), "MAY");
});
