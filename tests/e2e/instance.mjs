// Runs recorder and web instances from a copy of src/ with TikTok replaced:
// liveNow() reads <home>/live.json, and a fake record.js writes a journal
// until its channel leaves live.json or it gets SIGINT.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export async function codeRoot() {
  const root = await mkdtemp(join(tmpdir(), "lr-code-"));
  for (const file of ["src", "package.json"]) await cp(file, join(root, file), { recursive: true });
  for (const file of ["public", "node_modules"]) await symlink(join(process.cwd(), file), join(root, file));
  await writeFile(join(root, "src/probe.js"), `
import { readFileSync } from "node:fs";
import { join } from "node:path";
const live = () => { try { return JSON.parse(readFileSync(join(process.env.LIVE_RECORDER_HOME, "live.json"), "utf8")); } catch { return []; } };
export async function accountProfile(name) { return { nickname: "Tên " + name }; }
export async function liveNow(name) {
  if (live().includes("!error")) throw Error("rate limited");
  return live().includes(name.toLowerCase());
}
`);
  await writeFile(join(root, "src/record.js"), `
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { journal, analyze } from "./analysis.js";
const dir = process.env.LIVE_RECORDER_DIR;
// What the recorder asked for: channel, picture interval, quality, flags.
writeFileSync(join(dir, "fake-args.json"), JSON.stringify(process.argv.slice(2)));
const name = process.argv[2].toLowerCase();
const log = journal(dir, process.argv[4]);
// FAKE_NUMERIC_ROOM: a room id the web accepts, so parts from two machines
// group as one LIVE (one room per channel and run of the check).
const room = process.env.FAKE_NUMERIC_ROOM
  ? String(1e15 + [...name].reduce((n, c) => n * 31 + c.charCodeAt(0), 7) % 1e12 + Number(process.env.FAKE_NUMERIC_ROOM))
  : "room-" + name;
log("connected", { roomId: room, viewerCount: 5, totalLikeCount: 1 });
process.send?.({ connected: true });
const user = { userId: "7000000000000000001", uniqueId: "fan", nickname: "Fan" };
let n = 0;
const live = () => { try { return JSON.parse(readFileSync(join(process.env.LIVE_RECORDER_HOME, "live.json"), "utf8")); } catch { return []; } };
let done = false;
async function finish(reason) {
  if (done) return;
  done = true;
  log("stop", { reason });
  await analyze(dir);
  process.exit(0);
}
const timer = setInterval(() => {
  log("chat", { user, comment: "xin chào " + ++n, msgId: name + "-" + n });
  if (!live().includes(name)) finish("streamEnd");
}, 300);
process.on("SIGINT", () => finish("SIGINT"));
process.on("disconnect", () => finish("recorderExit"));
`);
  return root;
}

export class Instance {
  constructor(root, name, { port, syncPort, env = {} } = {}) {
    this.root = root;
    this.name = name;
    this.port = port;
    this.syncPort = syncPort;
    this.env = env;
    this.url = "http://127.0.0.1:" + port;
    this.procs = {};
    this.logs = [];
  }

  async init(files = {}) {
    this.home = await mkdtemp(join(tmpdir(), "lr-" + this.name + "-"));
    await mkdir(join(this.home, ".recorder"), { recursive: true });
    for (const [file, value] of Object.entries(files))
      await writeFile(join(this.home, file), typeof value === "string" ? value : JSON.stringify(value));
    await this.live([]);
    return this;
  }

  live(names) {
    return writeFile(join(this.home, "live.json"), JSON.stringify(names));
  }

  environment() {
    return {
      ...process.env,
      LIVE_RECORDER_HOME: this.home,
      PORT: String(this.port),
      ...(this.syncPort ? { LIVE_RECORDER_SYNC_PORT: String(this.syncPort) } : {}),
      LIVE_RECORDER_TIME_SCALE: "0.02",
      ...this.env,
    };
  }

  run(args, wait) {
    const proc = spawn(process.execPath, args, {
      cwd: this.root, env: this.environment(), stdio: ["ignore", "pipe", "pipe"],
    });
    const lines = [];
    for (const stream of [proc.stdout, proc.stderr])
      stream.on("data", (chunk) => {
        for (const line of String(chunk).split("\n").filter(Boolean)) {
          lines.push(line);
          this.logs.push(`[${this.name} ${args[0].split("/").pop()}] ${line}`);
          if (process.env.VERBOSE) console.log(this.logs.at(-1));
        }
      });
    const ready = new Promise((resolve, reject) => {
      const check = () => lines.some((l) => wait.test(l)) && resolve();
      proc.stdout.on("data", check);
      proc.stderr.on("data", check);
      proc.once("exit", (code) => reject(Error(`${this.name} ${args[0]} exited ${code}: ${lines.slice(-5).join(" | ")}`)));
    });
    return { proc, ready };
  }

  async start(what = ["recorder", "web"]) {
    if (what.includes("recorder")) {
      const { proc, ready } = this.run(["src/manager.js"], /Bộ ghi sẵn sàng/);
      this.procs.recorder = proc;
      await ready;
    }
    if (what.includes("web")) {
      const { proc, ready } = this.run(["src/web.js"], /^http:/);
      this.procs.web = proc;
      await ready;
    }
    if (what.includes("api")) {
      const { proc, ready } = this.run(["src/web.js", "--api"], /^api: \//);
      this.procs.api = proc;
      await ready;
    }
    return this;
  }

  async stop(what = ["recorder", "web", "api"], signal = "SIGINT") {
    for (const key of what) {
      const proc = this.procs[key];
      if (!proc || proc.exitCode !== null || proc.signalCode) continue;
      const exited = once(proc, "exit");
      proc.kill(signal);
      const timer = setTimeout(() => proc.kill("SIGKILL"), 15000);
      await exited;
      clearTimeout(timer);
      delete this.procs[key];
    }
  }

  // node <script> in this instance's environment, for pnpm commands.
  async command(script, ...args) {
    const proc = spawn(process.execPath, [script, ...args], { cwd: this.root, env: this.environment() });
    let out = "";
    proc.stdout.on("data", (c) => (out += c));
    proc.stderr.on("data", (c) => (out += c));
    const [code] = await once(proc, "exit");
    if (code !== 0) throw Error(`${script} ${args.join(" ")}: ${out}`);
    return out;
  }

  async get(path) {
    const response = await fetch(this.url + path);
    const body = await response.json();
    if (!response.ok) throw Object.assign(Error(body.error || response.status), { status: response.status, body });
    return body;
  }

  async post(path, body) {
    const response = await fetch(this.url + path, {
      method: "POST", headers: { "X-Recorder": "1" }, body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw Object.assign(Error(data.error || response.status), { status: response.status, body: data });
    return data;
  }

  read(file) {
    return readFile(join(this.home, file), "utf8");
  }

  async cleanup() {
    await this.stop();
    await rm(this.home, { recursive: true, force: true });
  }
}

export async function until(fn, { timeout = 20000, every = 200, message = "timeout" } = {}) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await new Promise((r) => setTimeout(r, every));
  }
  throw Error(message + (last ? ": " + last.message : ""));
}
