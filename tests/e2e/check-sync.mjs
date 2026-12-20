// Steps 5-8 with two instances on one machine. "osv" is the primary; "mac"
// starts standalone with data, joins, and reaches the primary through a TCP
// proxy that the check can cut, like an SSH tunnel dropping.
// Usage: node tests/e2e/check-sync.mjs   (VERBOSE=1 prints every log line)
// SYNC_VIA=unix: the Mac reaches osv's sync.sock through a socket proxy, as
// with ssh -L local.sock:remote.sock.
// SYNC_VIA=ssh: the Mac's recorder holds the tunnel itself (a stand-in ssh),
// joined with ssh://osv/<path>/sync.sock; cutting makes ssh fail and restart.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { createConnection, createServer } from "node:net";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { writeFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Instance, codeRoot, until } from "./instance.mjs";

const root = await codeRoot();
const viaSsh = process.env.SYNC_VIA === "ssh";
const sshDown = join(tmpdir(), "lr-ssh-down-" + process.pid);
const osv = new Instance(root, "osv", { port: 17470, syncPort: 17471 });
const mac = new Instance(root, "mac", {
  port: 17472,
  env: viaSsh ? { LIVE_RECORDER_SSH: fileURLToPath(new URL("../fixtures/fake-ssh.mjs", import.meta.url)), FAKE_SSH_DOWN: sshDown } : {},
});
const quick = { minutes: 5, gapSeconds: 1, jitterSeconds: 0 };

// The tunnel: 17473 -> 17471, can be cut and restored.
const viaUnix = process.env.SYNC_VIA === "unix";
let tunnelOpen = true;
const sockets = new Set();
const tunnel = createServer((socket) => {
  if (!tunnelOpen) return socket.destroy();
  const upstream = viaUnix ? createConnection(join(osv.home, ".recorder/sync.sock")) : createConnection(17471, "127.0.0.1");
  for (const s of [socket, upstream]) {
    sockets.add(s);
    s.on("error", () => {});
    s.on("close", () => sockets.delete(s));
  }
  socket.pipe(upstream).pipe(socket);
});
const tunnelSocket = join(tmpdir(), "lr-sync-" + process.pid + ".sock");
if (!viaUnix) tunnel.listen(17473, "127.0.0.1");
const cut = () => {
  if (viaSsh) return writeFileSync(sshDown, "");
  tunnelOpen = false;
  for (const s of sockets) s.destroy();
};
const restore = () => (viaSsh ? rmSync(sshDown, { force: true }) : (tunnelOpen = true));

const sessions = (instance) => instance.get("/sessions");
const plan = async (instance, name) => (await sessions(instance)).plans.find((p) => p.name === name);
const nodeId = async (instance) => JSON.parse(await instance.read(".recorder/node.json")).id;
const step = (text) => console.log("· " + text);

try {
  await osv.init({ ".recorder/checks.json": quick });
  await mac.init({
    ".recorder/checks.json": quick,
    ".recorder/saved-channels.json": ["alpha", "beta"],
    ".recorder/channel-notes.json": { alpha: { tags: ["Mac"], note: "ghi trên Mac" } },
    ".recorder/plans.json": [{ name: "homeplan", mode: "auto", quality: "none", adaptive: false, interval: 0, lastCheck: Date.now() }],
  });

  step("Mac ghi một phiên khi còn chạy một mình");
  await mac.start();
  await mac.live(["oldie"]);
  await mac.post("/start?name=oldie&when=now&quality=none");
  await until(async () => (await sessions(mac)).active.length === 1, { message: "oldie not recording" });
  await new Promise((r) => setTimeout(r, 1500));
  await mac.live([]);
  await until(async () => (await sessions(mac)).sessions.some((s) => s.status === "saved"), { message: "oldie not saved" });
  await mac.stop();
  // Like a session from before step 3: interactions.jsonl not packed.
  const oldDir = join(mac.home, "recordings", (await import("node:fs")).readdirSync(join(mac.home, "recordings")).find((d) => d.startsWith("oldie")));
  const { readInteractions } = await import("../../src/interactions.js");
  const { text } = await import("node:stream/consumers");
  const { writeFile, rm: remove } = await import("node:fs/promises");
  const rawText = await text(readInteractions(oldDir));
  await writeFile(join(oldDir, "interactions.jsonl"), rawText);
  await remove(join(oldDir, "interactions.jsonl.zst"));

  step("Mời và tham gia");
  const invite = await osv.command("src/node-admin.js", "invite", "Mac mini", "--self", "osv");
  const token = invite.match(/node:join \S+ (\S+)/)[1];
  if (viaUnix) tunnel.listen(tunnelSocket);
  await mac.command("src/node-admin.js", "join", viaSsh ? "ssh://osv" + join(osv.home, ".recorder/sync.sock")
    : viaUnix ? "unix:" + tunnelSocket : "http://127.0.0.1:17473", token);
  await osv.start();
  await mac.start();
  const osvId = await nodeId(osv);
  const macId = await nodeId(mac);

  step("Dữ liệu của Mac lên máy chính, phiên cũ có trong thư viện osv");
  await until(async () => (await sessions(osv)).savedChannels.length === 2, { message: "saved channels not on osv" });
  let o = await sessions(osv);
  assert.deepEqual(o.channelNotes.alpha, { tags: ["Mac"], note: "ghi trên Mac" });
  assert.equal(o.plans.find((p) => p.name === "homeplan").owner, macId);
  assert.deepEqual(o.nodes.map((n) => n.name).sort(), ["Mac mini", "osv"].sort());
  await until(async () => (await sessions(osv)).sessions.some((s) => s.id.startsWith("oldie") && s.status === "saved"),
    { message: "old session not archived on osv" });
  const oldie = (await sessions(osv)).sessions.find((s) => s.id.startsWith("oldie"));
  assert.equal(oldie.nodeName, "Mac mini");
  // summary.json goes before the packed interactions, so "saved" can show first.
  await until(async () => (await osv.get("/data?id=" + oldie.id)).available.includes("interactions.jsonl"),
    { message: "interactions not on osv" });
  const data = await osv.get("/data?id=" + oldie.id);
  assert.ok(data.rows.some((r) => r.type === "chat"));
  // Sent packed; the file on the Mac stays as it was.
  const download = await fetch(osv.url + "/download?id=" + oldie.id + "&file=interactions.jsonl");
  assert.equal(await download.text(), rawText);
  assert.ok(existsSync(join(oldDir, "interactions.jsonl")));
  assert.ok(existsSync(join(osv.home, ".recorder/archive", macId, oldie.id, "interactions.jsonl.zst")));
  const stats = await osv.get("/channel-stats?user=oldie");
  assert.equal(stats.totals.lives, 1);

  step("Sửa hai chiều");
  await osv.post("/pinned-channels", { add: ["beta"] });
  await until(async () => (await sessions(mac)).pinnedChannels.includes("beta"), { message: "pin not on mac" });
  await mac.post("/channel-notes", { name: "beta", tags: ["Từ Mac"], note: "" });
  await until(async () => (await sessions(osv)).channelNotes.beta?.tags[0] === "Từ Mac", { message: "note not on osv" });

  step("Mất kết nối giữa chừng: Mac vẫn sửa được, gửi lên khi nối lại");
  cut();
  await until(async () => (await sessions(mac)).sync?.online === false, { message: "mac still online" });
  await mac.post("/saved-channels", { add: ["gamma"] });
  await mac.post("/channel-notes", { name: "gamma", tags: [], note: "offline" });
  assert.ok((await sessions(mac)).sync.pending >= 2);
  // Both create a plan for the same channel while apart.
  await mac.post("/start?name=dup&when=auto&quality=none");
  await osv.post("/start?name=dup&when=auto&quality=none&node=" + osvId);
  restore();
  await until(async () => (await sessions(mac)).sync?.pending === 0, { message: "outbox not drained" });
  o = await sessions(osv);
  assert.ok(o.savedChannels.includes("gamma"));
  assert.equal(o.channelNotes.gamma.note, "offline");
  // The primary's plan wins; Mac drops its own copy.
  await until(async () => (await plan(mac, "dup"))?.owner === osvId, { message: "dup not settled" });
  assert.equal((await sessions(osv)).plans.filter((p) => p.name === "dup").length, 1);

  step("Xóa phiên trên Mac thì mất trên osv");
  const local = (await sessions(mac)).sessions.find((s) => s.id.startsWith("oldie"));
  const del = await fetch(mac.url + "/delete?id=" + local.id + "&disk=" + encodeURIComponent(local.disk ?? ""), {
    method: "POST", headers: { "X-Recorder": "1", "X-Confirm-Delete": local.id },
  });
  assert.equal(del.status, 200);
  await until(() => !existsSync(join(osv.home, ".recorder/archive", macId, local.id)), { message: "archive not deleted" });
  assert.ok(!(await sessions(osv)).sessions.some((s) => s.id === local.id));

  step("Chia việc: chọn máy, ghi trên máy khác, dừng từ máy chính");
  await osv.post(`/nodes?id=${osvId}&maxJobs=1`);
  await mac.live(["n1"]);
  const started = await osv.post(`/start?name=n1&when=now&quality=none&node=${macId}`);
  assert.equal(started.node, macId);
  await until(async () => (await sessions(mac)).active.some((id) => id.startsWith("n1")), { message: "n1 not on mac" });
  await until(async () => (await sessions(osv)).remoteJobs.some((j) => j.name === "n1" && j.node === macId), { message: "osv does not see n1" });
  assert.equal((await sessions(osv)).nodes.find((n) => n.id === macId).jobs, 1);
  await osv.post(`/stop?node=${macId}&name=n1`);
  await until(async () => !(await sessions(mac)).active.length, { message: "n1 not stopped" });
  // Only the recording stopped: n1 is still LIVE on both machines.
  assert.equal((await sessions(mac)).liveStatus?.n1?.live, true);
  await until(async () => (await sessions(osv)).liveStatus?.n1?.live === true, { message: "n1 not LIVE on osv after stop" });

  step("Máy giữ đầy chỗ thì chuyển lịch");
  await osv.live(["busy", "p1"]);
  await mac.live(["busy", "p1"]);
  await osv.post(`/start?name=busy&when=now&quality=none&node=${osvId}`);
  await until(async () => (await sessions(osv)).active.length === 1, { message: "busy not recording" });
  await osv.post(`/start?name=p1&when=auto&quality=none&node=${osvId}`);
  await until(async () => (await sessions(mac)).active.some((id) => id.startsWith("p1")), { message: "p1 not handed off" });
  assert.equal((await plan(osv, "p1")).owner, macId);
  assert.equal((await plan(osv, "p1")).home, osvId);
  await osv.live([]);
  await mac.live([]);
  await until(async () => !(await sessions(mac)).active.length && !(await sessions(osv)).active.length, { message: "jobs did not end" });
  // Home has room again and the plan is idle: it goes back to osv.
  await until(async () => (await plan(osv, "p1")).owner === osvId, { message: "p1 did not return home" });

  step("Kênh có hình có giới hạn riêng");
  // osv: data slots full (1/1) but one video slot; the Mac takes no video.
  await osv.post(`/nodes?id=${osvId}&maxJobs=1&maxVideo=1`);
  await osv.post(`/nodes?id=${macId}&maxVideo=0`);
  await until(async () => (await sessions(mac)).nodes.find((n) => n.id === macId)?.maxVideo === 0, { message: "maxVideo not synced" });
  await osv.live(["busy", "v1", "v2"]);
  await osv.post(`/start?name=busy&when=now&quality=none&node=${osvId}`);
  await until(async () => (await sessions(osv)).active.length === 1, { message: "busy not recording" });
  const v1 = await osv.post(`/start?name=v1&when=now&quality=sd`);
  assert.ok(!v1.node || v1.node === osvId, "video went to a machine without video slots");
  await until(async () => (await sessions(osv)).active.some((id) => id.startsWith("v1")), { message: "v1 not on osv" });
  const load = (await sessions(osv)).nodes.find((n) => n.id === osvId);
  assert.equal(load.jobs, 1);
  assert.equal(load.videoJobs, 1);
  await assert.rejects(osv.post(`/start?name=v2&when=now&quality=sd&node=${osvId}`), /kênh có hình/);
  await assert.rejects(osv.post(`/start?name=v2&when=now&quality=none&node=${osvId}`), /kênh dữ liệu/);
  await osv.live([]);
  await until(async () => !(await sessions(osv)).active.length, { message: "video jobs did not end" });
  await osv.post(`/nodes?id=${macId}&maxVideo=2`);

  step("Chuyển lịch bằng tay");
  await osv.post(`/transfer?name=homeplan&to=${osvId}`);
  await until(async () => (await plan(mac, "homeplan"))?.owner === osvId, { message: "manual move not on mac" });
  assert.equal((await plan(osv, "homeplan")).home, osvId);
  await osv.post(`/transfer?name=homeplan&to=${macId}`);
  await until(async () => (await plan(osv, "homeplan")).owner === macId, { message: "homeplan not back" });

  step("Ưu tiên ghi hình và sửa cài đặt riêng của máy khác");
  await osv.post(`/nodes?id=${osvId}&videoPriority=2`);
  await osv.post(`/nodes?id=${macId}&videoPriority=1`);
  await until(async () => (await sessions(osv)).nodes.find((n) => n.id === macId)?.videoPriority === 1, { message: "priority not in load" });
  await osv.live(["v3"]);
  const v3 = await osv.post(`/start?name=v3&when=now&quality=sd`);
  assert.equal(v3.node, macId, "video did not go to the machine with priority 1");
  await until(async () => (await sessions(mac)).active.some((id) => id.startsWith("v3")), { message: "v3 not on mac" });
  await osv.live([]);
  await until(async () => !(await sessions(mac)).active.length, { message: "v3 did not end" });
  const wanted = { quality: "sd", adaptive: false, interval: "45", previewMinutes: 0, minutes: 42 };
  const queued = await osv.post(`/node-command?node=${macId}`, { type: "setLocal", key: "defaults", value: wanted });
  assert.ok(queued.queued);
  await until(async () => (await mac.get("/sessions")).recordingSettings?.defaults?.minutes === 42, { message: "mac defaults not changed" });
  await until(async () => (await sessions(osv)).nodes.find((n) => n.id === macId)?.local?.defaults?.minutes === 42,
    { message: "mac settings not reported to osv" });
  await assert.rejects(osv.post(`/node-command?node=${macId}`, { type: "start", config: { name: "x" } }), /không hợp lệ/);

  step("Máy phụ ngoại tuyến 5 phút (thu nhỏ) thì lịch sang máy chính, nối lại thì về");
  await osv.post(`/nodes?id=${osvId}&maxJobs=4`);
  cut();
  await until(async () => (await plan(osv, "homeplan")).owner === osvId, { timeout: 30000, message: "no failover" });
  restore();
  await until(async () => (await plan(osv, "homeplan")).owner === macId, { timeout: 30000, message: "plan did not return" });
  await until(async () => (await plan(mac, "homeplan"))?.owner === macId, { message: "mac does not own homeplan" });

  step("Vòng kiểm tra kênh đã lưu chia cho hai máy");
  await osv.post("/check-live");
  await until(async () => {
    const lines = async (i) => (await i.read(".recorder/system-events.jsonl").catch(() => "")).split("\n")
      .filter((l) => l.includes('"type":"check"') && !l.includes('"plan"')).length;
    return (await lines(osv)) > 0 && (await lines(mac)) > 0;
  }, { message: "round not split" });

  step("Nhật ký vận hành của Mac có trên osv");
  await until(async () => (await osv.get("/system-events")).events.some((e) => e.node_id === macId && e.type === "recordStart"),
    { message: "mac system events missing on osv" });
  step("Sao lưu state.sqlite và dựng lại events.sqlite từ archive/ trên máy chính");
  const { readdirSync } = await import("node:fs");
  assert.ok(readdirSync(join(osv.home, ".recorder/backups")).some((f) => /^state-.*\.sqlite$/.test(f)));
  await until(async () => (await sessions(osv)).sessions.some((s) => s.id.startsWith("n1") && s.status === "saved"),
    { message: "n1 not archived" });
  const before = await osv.get("/channel-stats?user=n1");
  await osv.stop();
  await osv.command("src/db/rebuild.js");
  await osv.start(["web"]);
  const after = await osv.get("/channel-stats?user=n1");
  assert.equal(after.totals.lives, 1);
  assert.deepEqual(after.totals, before.totals);
  console.log("check-sync: ok");
} catch (error) {
  console.error([...osv.logs, ...mac.logs].slice(-60).join("\n"));
  throw error;
} finally {
  tunnel.close();
  cut();
  rmSync(sshDown, { force: true });
  await osv.cleanup();
  await mac.cleanup();
  await rm(root, { recursive: true, force: true });
}
