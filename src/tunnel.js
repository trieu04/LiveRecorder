import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { createConnection, createServer } from "node:net";
import { timing } from "./sync/timing.js";

// An SSH tunnel held by the process that needs it (the recorder on fd or the
// Mac, the web on the Mac). It forwards a local Unix socket to a socket on the
// other machine, so no TCP port is opened anywhere and nothing clashes. When
// the server refuses socket forwarding (AllowStreamLocalForwarding no) and the
// config names a TCP port there, it falls back to a random free local port.
// ssh is restarted after 2, 4, 8 … 60 seconds; the wait starts over once the
// tunnel has stayed up for a minute.

// macOS limits a socket path to 104 bytes.
export const maxSocketPath = 103;

export function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function connects(target) {
  return new Promise((resolve) => {
    const socket = createConnection(target);
    const done = (ok) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(1000, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

// ssh's words for a server that will not forward to a socket.
const refusedStream = /administratively prohibited|stream ?local forwarding|open failed/i;

export function sshTarget({ host, user, port }) {
  return { destination: user ? `${user}@${host}` : host, port };
}

export class Tunnel extends EventEmitter {
  constructor({ name, host, user, port, remote, remotePort, local, ssh, options = [], base = timing.tunnelRetry, max = timing.tunnelMax, stable = timing.tunnelStable }) {
    super();
    if (!/^[\w-]{1,32}$/.test(name ?? "")) throw Error("Tên tunnel không hợp lệ");
    if (!/^[\w.@-]+$/.test(host ?? "") || host.startsWith("-")) throw Error("Máy của tunnel không hợp lệ");
    if (user != null && !/^[\w.-]+$/.test(user)) throw Error("Tên người dùng SSH không hợp lệ");
    if (!remote && !remotePort) throw Error("Tunnel cần socket hoặc cổng ở máy kia");
    if (remote && !/^\/[^\s:]+\.sock$/.test(remote)) throw Error("Socket ở máy kia phải là đường dẫn tuyệt đối .sock");
    if (local && local.length > maxSocketPath) throw Error("Đường dẫn socket quá dài (tối đa 103 ký tự trên macOS)");
    Object.assign(this, { name, host, user, port, remote, remotePort, local, options, base, max, stable });
    this.ssh = ssh ?? process.env.LIVE_RECORDER_SSH ?? "ssh";
    this.mode = remote && local ? "unix" : "tcp";
    this.state = "stopped";
    this.attempts = 0;
    this.error = null;
    this.since = null;
    this.localPort = null;
  }

  // Where to send requests: unix:<socket> or http://127.0.0.1:<port>, or
  // null while the tunnel is down.
  get url() {
    if (this.state !== "up") return null;
    return this.mode === "unix" ? "unix:" + this.local : "http://127.0.0.1:" + this.localPort;
  }

  status() {
    return {
      name: this.name, host: this.host, state: this.state, mode: this.mode, url: this.url,
      since: this.since, error: this.error, attempts: this.attempts,
    };
  }

  start() {
    if (this.stopped === false) return this;
    this.stopped = false;
    this.spawn();
    return this;
  }

  async spawn() {
    if (this.stopped) return;
    this.set("starting");
    let forward;
    if (this.mode === "unix") forward = `${this.local}:${this.remote}`;
    else {
      this.localPort = await freePort();
      forward = `127.0.0.1:${this.localPort}:127.0.0.1:${this.remotePort}`;
    }
    if (this.stopped) return;
    const { destination, port } = sshTarget(this);
    const args = [
      "-N", "-T",
      "-o", "BatchMode=yes",
      "-o", "ExitOnForwardFailure=yes",
      "-o", "StreamLocalBindUnlink=yes",
      "-o", "ServerAliveInterval=15",
      "-o", "ServerAliveCountMax=3",
      ...this.options,
      ...(port ? ["-p", String(port)] : []),
      "-L", forward,
      "--", destination,
    ];
    const child = spawn(this.ssh, args, { stdio: ["ignore", "ignore", "pipe"] });
    this.child = child;
    let stderr = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => {
      stderr = (stderr + chunk).slice(-2000);
      // Socket forwarding refused on the server: use the TCP port instead.
      if (this.mode === "unix" && this.remotePort && refusedStream.test(chunk)) {
        this.mode = "tcp";
        this.switched = true;
        this.error = "Máy kia không cho chuyển tiếp socket, dùng cổng TCP ngẫu nhiên";
        this.set("starting");
        child.kill();
      }
    });
    child.once("error", (error) => {
      stderr = error.message;
    });
    child.once("close", (code, signal) => {
      clearTimeout(this.readyTimer);
      if (this.child === child) this.child = null;
      const upFor = this.state === "up" ? Date.now() - this.since : 0;
      if (this.stopped) return this.set("stopped");
      if (upFor >= this.stable) this.attempts = 0;
      // Moving to the TCP port is not a failure: start again at once.
      if (this.switched) {
        this.switched = false;
        this.retryTimer = setTimeout(() => this.spawn(), 0);
        return;
      }
      this.attempts++;
      const last = stderr.trim().split("\n").pop();
      if (!this.error?.startsWith("Máy kia không cho")) this.error = last || `ssh thoát (${signal ?? code})`;
      const wait = Math.min(this.max, this.base * 2 ** (this.attempts - 1));
      this.set("down", { retryIn: wait });
      this.retryTimer = setTimeout(() => this.spawn(), wait);
      this.retryTimer.unref?.();
    });
    this.waitReady(child);
  }

  // ssh -N says nothing on success: the tunnel is up once the local end
  // accepts connections.
  async waitReady(child, started = Date.now()) {
    if (this.child !== child || this.stopped) return;
    const target = this.mode === "unix" ? { path: this.local } : { host: "127.0.0.1", port: this.localPort };
    if (await connects(target)) {
      if (this.child !== child || this.stopped) return;
      if (!this.error?.startsWith("Máy kia không cho")) this.error = null;
      return this.set("up");
    }
    if (Date.now() - started > 30000) {
      this.error = "Tunnel không mở được sau 30 giây";
      return child.kill();
    }
    this.readyTimer = setTimeout(() => this.waitReady(child, started), 200);
    this.readyTimer.unref?.();
  }

  set(state, extra = {}) {
    if (state !== this.state) this.since = Date.now();
    this.state = state;
    this.emit("state", { ...this.status(), ...extra });
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    clearTimeout(this.readyTimer);
    const child = this.child;
    if (!child) return this.set("stopped");
    child.kill();
    await new Promise((resolve) => child.once("close", resolve));
  }
}

// node.json: "tunnels": [{ "name": "sync", "host": "osv", "remote":
// "/home/u/.recorder/sync.sock", "remotePort": 7451, "for": ["recorder"] }].
// The local end is a socket next to the data, named after the tunnel.
export function startTunnels(configs = [], { purpose, localSocket, log = () => {} } = {}) {
  const tunnels = new Map();
  for (const config of configs ?? []) {
    if (purpose && !(config.for ?? ["recorder"]).includes(purpose)) continue;
    try {
      const tunnel = new Tunnel({ ...config, local: config.local ?? localSocket(config.name) });
      tunnel.on("state", (s) => log(s));
      tunnels.set(config.name, tunnel.start());
    } catch (error) {
      log({ name: config?.name, state: "invalid", error: error.message });
    }
  }
  return tunnels;
}
