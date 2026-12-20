import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Tunnel, startTunnels } from "../../src/tunnel.js";
import { unixFetch } from "../../src/unix-fetch.js";

const ssh = fileURLToPath(new URL("../fixtures/fake-ssh.mjs", import.meta.url));
const until = async (check, ms = 5000) => {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) throw Error("timeout");
    await new Promise((r) => setTimeout(r, 25));
  }
};

async function remote() {
  const dir = mkdtempSync(join(tmpdir(), "lr-t-"));
  const handler = (req, res) => res.end("ok " + req.url);
  const sock = createServer(handler);
  await new Promise((r) => sock.listen(join(dir, "sync.sock"), r));
  const tcp = createServer(handler);
  await new Promise((r) => tcp.listen(0, "127.0.0.1", r));
  return {
    dir, socket: join(dir, "sync.sock"), port: tcp.address().port,
    close() {
      sock.close();
      tcp.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

test("tunnel qua socket: lên, gửi được, dừng thì xóa socket", async () => {
  const r = await remote();
  const t = new Tunnel({ name: "sync", host: "osv", remote: r.socket, local: join(r.dir, "t-sync.sock"), ssh }).start();
  await until(() => t.state === "up");
  assert.equal(t.url, "unix:" + join(r.dir, "t-sync.sock"));
  assert.equal(await (await unixFetch(t.url + ":/sync/hello")).text(), "ok /sync/hello");
  await t.stop();
  assert.equal(t.state, "stopped");
  assert.equal(t.url, null);
  r.close();
});

test("máy kia không cho chuyển tiếp socket thì dùng cổng TCP ngẫu nhiên", async () => {
  const r = await remote();
  process.env.FAKE_SSH_NO_STREAM = "1";
  const t = new Tunnel({ name: "sync", host: "osv", remote: r.socket, remotePort: r.port, local: join(r.dir, "t.sock"), ssh, base: 20 }).start();
  try {
    await until(() => t.state === "up");
    // The first connection shows the refusal.
    await unixFetch(t.url + ":/x").catch(() => {});
    await until(() => t.mode === "tcp" && t.state === "up");
    assert.match(t.url, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.notEqual(t.localPort, r.port);
    assert.equal(await (await fetch(t.url + "/v1/status")).text(), "ok /v1/status");
    assert.match(t.status().error, /không cho chuyển tiếp socket/);
  } finally {
    delete process.env.FAKE_SSH_NO_STREAM;
    await t.stop();
    r.close();
  }
});

test("mất máy kia thì thử lại với thời gian chờ tăng dần, có lại thì lên", async () => {
  const r = await remote();
  const down = join(r.dir, "down");
  writeFileSync(down, "");
  process.env.FAKE_SSH_DOWN = down;
  const states = [];
  const t = new Tunnel({ name: "sync", host: "osv", remote: r.socket, local: join(r.dir, "t.sock"), ssh, base: 30, max: 120 });
  t.on("state", (s) => states.push(s));
  t.start();
  try {
    await until(() => t.attempts >= 3);
    assert.equal(t.state === "down" || t.state === "starting", true);
    assert.match(t.error, /Connection refused/);
    const waits = states.filter((s) => s.retryIn).map((s) => s.retryIn);
    assert.deepEqual(waits.slice(0, 3), [30, 60, 120]);
    rmSync(down);
    await until(() => t.state === "up");
    assert.equal(t.error, null);
    // The tunnel drops (osv restarts): it comes back by itself.
    writeFileSync(down, "");
    await until(() => t.state !== "up");
    rmSync(down);
    await until(() => t.state === "up");
  } finally {
    delete process.env.FAKE_SSH_DOWN;
    await t.stop();
    r.close();
  }
});

test("cấu hình sai bị từ chối, startTunnels chỉ mở tunnel cho đúng tiến trình", async () => {
  assert.throws(() => new Tunnel({ name: "sync", host: "-oProxyCommand=x", remote: "/a.sock", local: "b.sock" }), /Máy/);
  assert.throws(() => new Tunnel({ name: "sync", host: "osv", remote: "a.sock", local: "b.sock" }), /tuyệt đối/);
  assert.throws(() => new Tunnel({ name: "sync", host: "osv", remote: "/a.sock", local: "/" + "x".repeat(110) + ".sock" }), /quá dài/);
  const log = [];
  const tunnels = startTunnels([
    { name: "api", host: "osv", remote: "/a/api.sock", for: ["web"] },
    { name: "bad", host: "-x", remote: "/a.sock" },
  ], { purpose: "recorder", localSocket: (n) => n + ".sock", log: (s) => log.push(s) });
  assert.equal(tunnels.size, 0);
  assert.equal(log[0].state, "invalid");
});
