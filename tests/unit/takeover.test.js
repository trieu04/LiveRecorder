import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// System events go to a scratch home, not the project folder.
const home = mkdtempSync(join(tmpdir(), "lr-takeover-"));
process.env.LIVE_RECORDER_HOME = home;
test.after(() => rmSync(home, { recursive: true, force: true }));
const { applyOp, plans } = await import("../../src/db/state.js");
const { openState } = await import("../../src/db/state.js");
const { Hub } = await import("../../src/sync/server.js");
const { timing } = await import("../../src/sync/timing.js");

const at = { authority: true, self: "p", from: "p" };
const started = 1_700_000_000_000;
const fdJob = (extra = {}) => ({
  name: "alpha", channel: "Alpha", id: "Alpha-2026-12-24T10-00-00.000Z-abc123", quality: "best", mode: "now",
  interval: 15, adaptive: true, previewMinutes: null, started, ...extra,
});

// osv (primary) and fd; osv runs jobs through local.command like the recorder.
function setup({ maxVideo = 2 } = {}) {
  const db = openState(":memory:");
  db.run(`INSERT INTO nodes (id, name, role, max_jobs, max_video, video_priority, rev) VALUES
    ('p', 'osv', 'primary', 8, ${maxVideo}, 2, 0), ('s', 'fd', 'secondary', 8, 2, 1, 0)`);
  const jobs = [];
  const sent = [];
  const local = {
    status: () => ({ jobs }),
    reload() {},
    command(command) {
      sent.push(command);
      if (command.type === "start") jobs.push({ name: command.config.name.toLowerCase(), id: "osv-" + jobs.length,
        quality: command.config.quality, started: Date.now(), takeover: command.config.takeover });
      if (command.type === "recordPlan") jobs.push({ name: command.name, id: "osv-" + jobs.length,
        quality: command.quality, started: Date.now(), takeover: command.takeover });
      if (command.type === "stop") jobs.splice(jobs.findIndex((j) => j.name === command.name), 1);
      return {};
    },
  };
  const h = new Hub({ db, self: { id: "p", name: "osv" }, local });
  return { db, h, jobs, sent };
}
// fd's last report, aged as if it went quiet that long ago.
function quiet(h, report, age) {
  h.setReport("s", report);
  h.reports.get("s").at -= age;
}

test("fd im lặng quá thời hạn thì osv ghi thay với cùng chất lượng và chu kỳ ảnh", () => {
  const { h, jobs, sent } = setup();
  quiet(h, { jobs: [fdJob()] }, timing.takeover / 2);
  h.takeover();
  assert.equal(jobs.length, 0, "đã ghi thay khi fd mới im lặng một lúc");
  h.reports.get("s").at -= timing.takeover;
  h.takeover();
  assert.equal(sent.length, 1);
  const { config } = sent[0];
  assert.equal(sent[0].type, "start");
  assert.equal(config.name, "Alpha");
  assert.equal(config.quality, "best");
  assert.equal(config.interval, 15);
  assert.equal(config.adaptive, true);
  assert.equal(config.takeover.from, "s");
  assert.equal(config.takeover.started, started);
  // One stand-in per session, also on later passes.
  h.takeover();
  assert.equal(sent.length, 1);
  const [t] = h.takeovers();
  assert.equal(t.node, "p");
  assert.equal(t.from, "s");
  assert.equal(t.fromName, "fd");
  assert.equal(t.wanted, "best");
});

test("hết chỗ ghi hình thì vẫn ghi dữ liệu và báo trên web", () => {
  const { h, sent } = setup({ maxVideo: 0 });
  quiet(h, { jobs: [fdJob()] }, timing.takeover + 1);
  h.takeover();
  assert.equal(sent[0].config.quality, "none");
  assert.equal(sent[0].config.adaptive, false);
  assert.equal(sent[0].config.takeover.quality, "best");
  const [t] = h.takeovers();
  assert.equal(t.quality, "none");
  assert.equal(t.wanted, "best");
});

test("không máy nào còn chỗ thì chờ, có chỗ thì ghi", () => {
  const { db, h, sent } = setup();
  db.run("UPDATE nodes SET max_jobs = 0, max_video = 0 WHERE id = 'p'");
  quiet(h, { jobs: [fdJob()] }, timing.takeover + 1);
  h.takeover();
  assert.equal(sent.length, 0);
  assert.equal(h.takeovers()[0].waiting, true);
  db.run("UPDATE nodes SET max_jobs = 8, max_video = 2 WHERE id = 'p'");
  h.takeover();
  assert.equal(sent.length, 1);
  assert.ok(!h.takeovers().some((t) => t.waiting));
});

test("tắt bộ ghi đúng cách hoặc dừng ghi bằng tay thì không ghi thay", () => {
  const { h, sent } = setup();
  // The recorder's last report on Ctrl+C carries no recordings.
  quiet(h, { jobs: [], leaving: true }, timing.takeover + 1);
  h.takeover();
  // Stopped from the web just before fd went quiet.
  quiet(h, { jobs: [fdJob()] }, timing.takeover + 1);
  h.send("s", { type: "stop", name: "alpha" });
  h.take("s");
  h.takeover();
  assert.equal(sent.length, 0);
});

test("lịch tự ghi đang ghi trên fd chuyển sang osv cùng lúc ghi thay", () => {
  const { db, h, sent } = setup();
  applyOp(db, { entity: "plan", key: "alpha", op: "create",
    payload: { mode: "auto", quality: "best", adaptive: false, interval: 30, owner: "s", home: "s" } }, at);
  quiet(h, { jobs: [fdJob({ mode: "auto" })] }, timing.takeover + 1);
  h.takeover();
  assert.equal(plans(db).find((p) => p.name === "alpha").owner, "p");
  assert.equal(plans(db).find((p) => p.name === "alpha").home, "s");
  assert.equal(sent.at(-1).type, "recordPlan");
  assert.equal(sent.at(-1).quality, "best");
  assert.equal(sent.at(-1).takeover.from, "s");
});

test("fd quay lại mà vẫn đang ghi phiên cũ thì osv dừng bản ghi thay và trả lịch", () => {
  const { db, h, jobs, sent } = setup();
  applyOp(db, { entity: "plan", key: "alpha", op: "create",
    payload: { mode: "auto", quality: "best", adaptive: false, interval: 30, owner: "s", home: "s" } }, at);
  quiet(h, { jobs: [fdJob({ mode: "auto" })] }, timing.takeover + 1);
  h.takeover();
  assert.equal(jobs.length, 1);
  // Only the link was down: fd still records the same session.
  h.setReport("s", { jobs: [fdJob({ mode: "auto" })] });
  h.takeover();
  assert.equal(sent.at(-1).type, "stop");
  assert.equal(jobs.length, 0);
  assert.equal(plans(db).find((p) => p.name === "alpha").owner, "s");
});

test("fd quay lại sau khi mất điện (không còn ghi) thì osv ghi tiếp tới hết LIVE", () => {
  const { h, jobs, sent } = setup();
  quiet(h, { jobs: [fdJob()] }, timing.takeover + 1);
  h.takeover();
  h.setReport("s", { jobs: [] });
  h.takeover();
  assert.equal(jobs.length, 1);
  assert.equal(sent.filter((c) => c.type === "stop").length, 0);
  assert.equal(h.takeovers()[0].back, true);
});
