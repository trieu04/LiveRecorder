import test from "node:test";
import assert from "node:assert/strict";
import {
  applyChanges, applyOp, changesSince, channelNotes, confirm, currentRev, enqueue,
  openState, outbox, plans, savedChannels, snapshotOps,
} from "../../src/db/state.js";
import { change, importLegacy } from "../../src/shared-state.js";

const primary = { id: "p", role: "primary" };
const secondary = { id: "s", role: "secondary" };
const at = (ctx) => ({ authority: true, self: "p", from: "p", ...ctx });

test("máy chính cấp rev tăng dần cho mỗi thao tác", () => {
  const db = openState(":memory:");
  applyOp(db, { entity: "channel", key: "A", op: "set", payload: { saved: true } }, at());
  applyOp(db, { entity: "tag", key: "a", op: "add", payload: { label: "Bán hàng" } }, at());
  assert.equal(currentRev(db), 2);
  assert.deepEqual(savedChannels(db), ["a"]);
  // Adding a label that already exists does nothing and costs no rev.
  assert.deepEqual(applyOp(db, { entity: "tag", key: "a", op: "add", payload: { label: "Bán hàng" } }, at()).rows, []);
  assert.equal(currentRev(db), 2);
  const { changes, rev } = changesSince(db, 1);
  assert.equal(rev, 2);
  assert.deepEqual(Object.keys(changes), ["channel_tags"]);
});

test("quá 12 nhãn thì bỏ thao tác thêm và ghi sự kiện vận hành", () => {
  const db = openState(":memory:");
  const logged = [];
  for (let i = 0; i < 12; i++)
    applyOp(db, { entity: "tag", key: "a", op: "add", payload: { label: "t" + i } }, at());
  const result = applyOp(db, { entity: "tag", key: "a", op: "add", payload: { label: "x" } },
    at({ remote: true, from: "s", log: (type) => logged.push(type) }));
  assert.match(result.rejected, /12/);
  assert.deepEqual(logged, ["tagLimit"]);
  applyOp(db, { entity: "tag", key: "a", op: "remove", payload: { tag: "t0" } }, at());
  assert.equal(channelNotes(db).a.tags.length, 11);
});

test("ghi chú bị ghi đè từ máy khác thì lưu lại bản cũ", () => {
  const db = openState(":memory:");
  const logged = [];
  applyOp(db, { entity: "channel", key: "a", op: "set", payload: { note: "Bản của osv" } }, at());
  applyOp(db, { entity: "channel", key: "a", op: "set", payload: { note: "Bản của Mac", prevNote: "" } },
    at({ remote: true, from: "s", log: (type, data) => logged.push([type, data.old]) }));
  assert.deepEqual(logged, [["noteOverwritten", "Bản của osv"]]);
  assert.equal(channelNotes(db).a.note, "Bản của Mac");
});

test("lịch: mỗi kênh một lịch, chuyển và xóa kiểm tra máy giữ", () => {
  const db = openState(":memory:");
  const plan = { mode: "auto", quality: "none", adaptive: false, interval: 0, start: 0, end: 0 };
  applyOp(db, { entity: "plan", key: "a", op: "create", payload: { ...plan, owner: "p" } }, at());
  const twice = applyOp(db, { entity: "plan", key: "A", op: "create", payload: { ...plan, owner: "s" } }, at({ remote: true, from: "s" }));
  assert.match(twice.rejected, /đã có lịch/);
  assert.equal(twice.rows[0].row.owner, "p");
  assert.match(applyOp(db, { entity: "plan", key: "a", op: "transfer", payload: { from: "s", to: "s" } }, at()).rejected, /chuyển/);
  applyOp(db, { entity: "plan", key: "a", op: "transfer", payload: { from: "p", to: "s" } }, at());
  assert.deepEqual(plans(db, "s").map((p) => [p.name, p.home, p.owner]), [["a", "p", "s"]]);
  // A machine that still believes it owns the plan cannot delete it.
  assert.match(applyOp(db, { entity: "plan", key: "a", op: "delete", payload: { owner: "p" } }, at({ remote: true, from: "p" })).rejected, /chuyển/);
  applyOp(db, { entity: "plan", key: "a", op: "delete", payload: { owner: "s" } }, at({ remote: true, from: "s" }));
  assert.deepEqual(plans(db), []);
  // The primary picks a machine when none was given.
  applyOp(db, { entity: "plan", key: "b", op: "create", payload: plan }, at({ choose: () => "s" }));
  assert.equal(plans(db, "s")[0].home, "s");
});

test("máy phụ áp ngay, xếp hàng chờ, và không bị bản kéo về ghi đè", () => {
  const main = openState(":memory:");
  const copy = openState(":memory:");
  change("channel", "a", "set", { note: "từ osv" }, { db: main, node: primary });
  applyChanges(copy, changesSince(main, 0));
  assert.equal(channelNotes(copy).a.note, "từ osv");
  change("channel", "a", "set", { note: "từ Mac", prevNote: "từ osv" }, { db: copy, node: secondary });
  change("channel", "b", "set", { saved: true }, { db: copy, node: secondary });
  assert.equal(outbox(copy).length, 2);
  // A pull while the edit is queued keeps the local value.
  change("channel", "a", "set", { pinned: true }, { db: main, node: primary });
  applyChanges(copy, changesSince(main, 1));
  assert.equal(channelNotes(copy).a.note, "từ Mac");
  // The primary applies the queue in order and answers with its rows.
  for (const op of outbox(copy)) {
    const result = applyOp(main, op, { authority: true, self: "p", from: "s", remote: true });
    confirm(copy, op.op_id, result);
  }
  assert.equal(outbox(copy).length, 0);
  applyChanges(copy, changesSince(main, 2));
  assert.equal(channelNotes(main).a.note, "từ Mac");
  assert.deepEqual(savedChannels(copy), ["b"]);
  assert.equal(copy.get("SELECT pinned FROM channels WHERE name = 'a'").pinned, 1);
});

test("phân trang thay đổi theo rev không bỏ sót dòng", () => {
  const db = openState(":memory:");
  for (let i = 0; i < 25; i++) change("channel", "c" + i, "set", { saved: true }, { db, node: primary });
  const copy = openState(":memory:");
  let since = 0;
  for (let page = 0; page < 10; page++) {
    const result = changesSince(db, since, 10);
    applyChanges(copy, result);
    since = result.rev;
    if (!result.more) break;
  }
  assert.equal(since, 25);
  assert.equal(savedChannels(copy).length, 25);
});

test("nhập tệp JSON cũ một lần, lịch cũ thuộc máy hiện tại", () => {
  const db = openState(":memory:");
  const files = {
    "saved-channels.json": ["b", "a"],
    "channel-notes.json": { a: { tags: ["Game", "Nhạc"], note: "tối" } },
    "recording-settings.json": { defaults: { quality: "best", minutes: 30 }, channels: { a: { quality: "none", adaptive: false, previewMinutes: 10 } } },
    "checks.json": { minutes: 6, gapSeconds: 60, jitterSeconds: 2 },
    "plans.json": [{ name: "Shop", mode: "auto", quality: "audio", adaptive: false, interval: 0, start: 0, end: 0, lastCheck: 5, disk: "", folder: "x" }],
  };
  importLegacy(db, primary, (name) => files[name]);
  importLegacy(db, primary, () => { throw Error("read twice"); });
  assert.deepEqual(savedChannels(db), ["b", "a"]);
  assert.deepEqual(channelNotes(db).a, { tags: ["Game", "Nhạc"], note: "tối" });
  const [plan] = plans(db, "p");
  assert.deepEqual([plan.name, plan.home, plan.lastCheck, plan.folder], ["shop", "p", 5, "x"]);
  // A former standalone sends all of it to a new primary.
  const ops = snapshotOps(db, "s");
  assert.ok(ops.some((o) => o.entity === "plan" && o.payload.owner === "s"));
  assert.equal(ops.filter((o) => o.entity === "tag").length, 2);
});

test("máy phụ nhập tệp cũ thì đưa vào hàng chờ", () => {
  const db = openState(":memory:");
  importLegacy(db, secondary, (name) => (name === "saved-channels.json" ? ["x"] : undefined));
  assert.deepEqual(outbox(db).map((o) => [o.entity, o.key]), [["channel", "x"]]);
  enqueue(db, { op_id: "1", entity: "channel", key: "y", op: "set", payload: {} });
  assert.equal(outbox(db).length, 2);
});

test("giới hạn kênh có hình riêng, chuyển từ cờ video cũ", async () => {
  const { mkdtempSync, readFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { DatabaseSync } = await import("node:sqlite");
  const dir = mkdtempSync(join(tmpdir(), "state-"));
  try {
    // A database created before max_video: video=0 means no video slots,
    // video=1 keeps as many as the data-only limit.
    const file = join(dir, "state.sqlite");
    const old = new DatabaseSync(file);
    old.exec(readFileSync(new URL("../../src/db/migrations/state/001-init.sql", import.meta.url), "utf8"));
    old.exec("PRAGMA user_version = 1");
    old.exec("INSERT INTO nodes (id, name, role, max_jobs, video, rev) VALUES ('a', 'A', 'primary', 6, 1, 1), ('b', 'B', 'secondary', 3, 0, 2)");
    old.close();
    const db = openState(file);
    const rows = Object.fromEntries(db.all("SELECT id, max_jobs, max_video FROM nodes").map((n) => [n.id, n]));
    assert.equal(rows.a.max_video, 6);
    assert.equal(rows.b.max_video, 0);
    applyOp(db, { entity: "node", key: "a", op: "set", payload: { max_jobs: 12, max_video: 4 } }, at({ self: "a", from: "a" }));
    assert.deepEqual({ ...db.get("SELECT max_jobs, max_video FROM nodes WHERE id = 'a'") }, { max_jobs: 12, max_video: 4 });
    assert.throws(() => applyOp(db, { entity: "node", key: "a", op: "set", payload: { max_video: 101 } }, at({ self: "a", from: "a" })));
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("máy chọn theo giới hạn riêng của kênh dữ liệu và kênh có hình", async () => {
  const { fits } = await import("../../src/sync/server.js");
  const n = { jobs: 12, maxJobs: 12, videoJobs: 3, maxVideo: 4 };
  assert.equal(fits(n, "none"), false);
  assert.equal(fits(n, "sd"), true);
  assert.equal(fits({ ...n, videoJobs: 4 }, "best"), false);
  assert.equal(fits({ ...n, jobs: 0 }, "audio"), true);
});
