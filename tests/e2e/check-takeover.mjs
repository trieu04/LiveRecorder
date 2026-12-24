// Takeover with two instances: "osv" is the primary, "fd" a secondary that
// reaches osv through a TCP proxy the check can cut. When fd goes quiet while
// recording, osv records its channels with the same settings; when fd comes
// back still recording, osv stops its copy.
// Usage: node tests/e2e/check-takeover.mjs   (VERBOSE=1 prints every log line)
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { createConnection, createServer } from "node:net";
import { join } from "node:path";
import { Instance, codeRoot, until } from "./instance.mjs";

const root = await codeRoot();
const env = { FAKE_NUMERIC_ROOM: String(process.pid) };
const osv = new Instance(root, "osv", { port: 17480, syncPort: 17481, env });
const fd = new Instance(root, "fd", { port: 17482, env });
const quick = { minutes: 5, gapSeconds: 1, jitterSeconds: 0 };

let tunnelOpen = true;
const sockets = new Set();
const tunnel = createServer((socket) => {
  if (!tunnelOpen) return socket.destroy();
  const upstream = createConnection(17481, "127.0.0.1");
  for (const s of [socket, upstream]) {
    sockets.add(s);
    s.on("error", () => {});
    s.on("close", () => sockets.delete(s));
  }
  socket.pipe(upstream).pipe(socket);
});
tunnel.listen(17483, "127.0.0.1");
const cut = () => {
  tunnelOpen = false;
  for (const s of sockets) s.destroy();
};
const restore = () => (tunnelOpen = true);

const sessions = (instance) => instance.get("/sessions");
const nodeId = async (instance) => JSON.parse(await instance.read(".recorder/node.json")).id;
const recording = async (instance, name) => (await sessions(instance)).active.find((id) => id.startsWith(name + "-"));
const step = (text) => console.log("· " + text);
const both = (names) => Promise.all([osv.live(names), fd.live(names)]);
const args = (instance, id) => JSON.parse(readFileSync(join(instance.home, "recordings", id, "fake-args.json"), "utf8"));
const events = async (instance, type) => (await instance.read(".recorder/system-events.jsonl").catch(() => ""))
  .split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e.type === type);

try {
  await osv.init({ ".recorder/checks.json": quick });
  await fd.init({ ".recorder/checks.json": quick });
  const invite = await osv.command("src/node-admin.js", "invite", "fd", "--self", "osv");
  await fd.command("src/node-admin.js", "join", "http://127.0.0.1:17483", invite.match(/node:join \S+ (\S+)/)[1]);
  await osv.start();
  await fd.start();
  const osvId = await nodeId(osv);
  const fdId = await nodeId(fd);
  await until(async () => (await sessions(osv)).nodes.find((n) => n.id === fdId)?.online, { message: "fd not online" });
  await osv.post(`/nodes?id=${fdId}&videoPriority=1`);
  await osv.post(`/nodes?id=${osvId}&videoPriority=2`);

  step("Mất mạng giữa chừng: osv ghi thay cả hình, fd nối lại vẫn ghi thì osv dừng bản ghi thay");
  await both(["alpha", "delta"]);
  const a = await osv.post(`/start?name=alpha&when=now&quality=sd&interval=15`);
  assert.equal(a.node, fdId, "video did not go to fd first");
  await osv.post(`/start?name=delta&when=auto&quality=sd&interval=20&node=${fdId}`);
  await until(async () => (await recording(fd, "alpha")) && (await recording(fd, "delta")), { message: "fd not recording" });
  await until(async () => (await sessions(osv)).remoteJobs.filter((j) => j.node === fdId).length === 2, { message: "osv does not see fd jobs" });
  cut();
  const standIn = await until(() => recording(osv, "alpha"), { message: "osv did not take alpha over" });
  const standPlan = await until(() => recording(osv, "delta"), { message: "osv did not take delta over" });
  // Same content as on fd: video quality and picture interval.
  assert.deepEqual(args(osv, standIn).slice(1, 3), ["15", "sd"]);
  assert.deepEqual(args(osv, standPlan).slice(1, 3), ["20", "sd"]);
  let o = await sessions(osv);
  assert.equal(o.plans.find((p) => p.name === "delta").owner, osvId, "plan did not move with the takeover");
  assert.equal(o.plans.find((p) => p.name === "delta").home, fdId);
  const t = o.takeovers.find((x) => x.name === "alpha");
  assert.equal(t.from, fdId);
  assert.equal(t.fromName, "fd");
  assert.equal(t.node, osvId);
  assert.equal(t.wanted, "sd");
  assert.equal(o.recordingConfigs[standIn].takeover.from, fdId);
  assert.ok(await recording(fd, "alpha"), "fd stopped recording while cut off");
  restore();
  await until(async () => !(await recording(osv, "alpha")) && !(await recording(osv, "delta")), { timeout: 30000, message: "stand-ins did not stop" });
  assert.ok(await recording(fd, "alpha"));
  assert.ok(await recording(fd, "delta"));
  await until(async () => (await sessions(osv)).plans.find((p) => p.name === "delta").owner === fdId, { message: "plan not back on fd" });
  assert.ok((await events(osv, "takeoverEnd")).some((e) => e.channel === "alpha"));
  await both([]);
  await until(async () => !(await sessions(fd)).active.length, { message: "fd jobs did not end" });
  // Both machines' parts are one LIVE on osv.
  await until(async () => {
    const live = (await sessions(osv)).lives.find((l) => l.id.startsWith("alpha-") || l.sources?.some((s) => s.id.startsWith("alpha-")));
    return live && new Set(live.sources.map((s) => s.node ?? osvId)).size === 2;
  }, { timeout: 30000, message: "alpha parts not grouped as one LIVE" }).catch(async (error) => {
    console.log(JSON.stringify((await sessions(osv)).lives.filter((l) => l.id.startsWith("alpha")).map((l) => ({ id: l.id, roomId: l.roomId, sources: l.sources.map((s) => [s.id, s.node, s.roomId, s.status]) })), null, 1));
    throw error;
  });
  await osv.post("/cancel?id=delta");

  step("Mất điện: osv ghi thay, fd bật lại không ghi thì osv ghi tới hết LIVE");
  await both(["beta"]);
  await osv.post(`/start?name=beta&when=now&quality=sd&interval=10&node=${fdId}`);
  await until(() => recording(fd, "beta"), { message: "beta not on fd" });
  await until(async () => (await sessions(osv)).remoteJobs.some((j) => j.name === "beta"), { message: "osv does not see beta" });
  await fd.stop(["recorder"], "SIGKILL");
  await until(() => recording(osv, "beta"), { message: "osv did not take beta over" });
  await fd.start(["recorder"]);
  await until(async () => (await sessions(osv)).nodes.find((n) => n.id === fdId)?.online, { message: "fd not back" });
  await until(async () => (await sessions(osv)).takeovers.find((x) => x.name === "beta")?.back, { message: "takeover does not show fd back" });
  await new Promise((r) => setTimeout(r, 2000));
  assert.ok(await recording(osv, "beta"), "osv stopped beta after fd came back without it");
  assert.ok(!(await recording(fd, "beta")));
  await both([]);
  await until(async () => !(await recording(osv, "beta")), { message: "beta did not end" });

  step("Tắt bộ ghi fd bằng Ctrl+C thì không ghi thay");
  await both(["gamma"]);
  await osv.post(`/start?name=gamma&when=now&quality=none&node=${fdId}`);
  await until(() => recording(fd, "gamma"), { message: "gamma not on fd" });
  await until(async () => (await sessions(osv)).remoteJobs.some((j) => j.name === "gamma"), { message: "osv does not see gamma" });
  await fd.stop(["recorder"]);
  await new Promise((r) => setTimeout(r, 4000));
  assert.ok(!(await recording(osv, "gamma")), "osv took over a recording stopped on purpose");
  assert.ok(!(await events(osv, "takeover")).some((e) => e.channel === "gamma"));

  step("Dừng ghi từ web rồi fd mất kết nối thì không ghi lại");
  await fd.start(["recorder"]);
  await until(async () => (await sessions(osv)).nodes.find((n) => n.id === fdId)?.online, { message: "fd not back" });
  await osv.post(`/start?name=gamma&when=now&quality=none&node=${fdId}`);
  await until(async () => (await sessions(osv)).remoteJobs.some((j) => j.name === "gamma"), { message: "osv does not see gamma" });
  cut();
  await osv.post(`/stop?node=${fdId}&name=gamma`).catch(() => {});
  await new Promise((r) => setTimeout(r, 4000));
  assert.ok(!(await recording(osv, "gamma")), "osv took over a recording stopped from the web");
  restore();
  await both([]);
  assert.ok(readdirSync(join(osv.home, "recordings")).some((d) => d.startsWith("alpha-")));
  console.log("check-takeover: ok");
} catch (error) {
  console.error([...osv.logs, ...fd.logs].slice(-60).join("\n"));
  throw error;
} finally {
  tunnel.close();
  cut();
  await osv.cleanup();
  await fd.cleanup();
  await rm(root, { recursive: true, force: true });
}
