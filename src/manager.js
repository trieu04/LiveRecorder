import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer, createConnection } from "node:net";
import { basename, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { recordingRoot } from "./storage.js";

const base = fileURLToPath(new URL("../", import.meta.url));
const socket = ".recorder/control.sock";
const file = ".recorder/plans.json";

// One local manager owns the children even across web server restarts.
// Use a short relative Unix socket path (macOS limits it to 104 bytes).
export const offlineMessage =
  "Bộ ghi chưa chạy. Mở terminal riêng và chạy pnpm run recorder.";

// A short connection per command lets the web server survive recorder restarts.
export async function requestManager(command, data) {
  const client = createConnection(socket);
  try {
    await once(client, "connect");
    const lines = createInterface({ input: client });
    client.write(JSON.stringify({ command, data }) + "\n");
    for await (const line of lines) return JSON.parse(line);
    throw Error("Mất kết nối bộ ghi");
  } catch (error) {
    if (["ECONNREFUSED", "ENOENT"].includes(error.code)) {
      if (command === "list")
        return { online: false, unavailable: true, jobs: [], plans: [] };
      return { error: offlineMessage };
    }
    throw error;
  } finally {
    client.destroy();
  }
}

export function schedule(params, now = Date.now()) {
  const mode = params.get("when") ?? "now";
  const start = Number(params.get("start") || 0);
  const end = Number(params.get("end") || 0);
  const valid = (n) =>
    Number.isSafeInteger(n) && n > now && n <= 8640000000000000;
  if (
    !["now", "timer", "auto"].includes(mode) ||
    (mode === "timer" ? !valid(start) : start !== 0)
  )
    throw Error("Chọn thời điểm bắt đầu trong tương lai");
  if (end !== 0 && (!valid(end) || end <= start))
    throw Error("Giờ dừng phải sau giờ bắt đầu");
  return { mode, start, end };
}

async function runManager() {
  const jobs = new Map();
  const plans = new Map();
  const interrupted = new Set();
  process.chdir(base);
  mkdirSync(".recorder", { recursive: true, mode: 0o700 });
  let stopping = false;
  // A full disk must not crash the manager or leave a rejected schedule running.
  let dirty = false;
  const save = () => {
    writeFileSync(
      file + ".tmp",
      JSON.stringify([...plans.values()].map((p) => p.config)),
      { mode: 0o600 },
    );
    renameSync(file + ".tmp", file);
    dirty = false;
  };
  function remove(key) {
    if (!plans.delete(key)) return;
    dirty = true;
    try {
      save();
    } catch {
      /* Retry on the next tick. */
    }
  }
  function stop(job) {
    if (!job.stopping) {
      job.stopping = true;
      job.child.kill("SIGINT");
    }
  }
  function record(config) {
    const { name, interval, quality, disk } = config;
    const key = name.toLowerCase();
    const dir = mkdtempSync(
      join(
        recordingRoot(disk, config.folder),
        name + "-" + new Date().toISOString().replaceAll(":", "-") + "-",
      ),
    );
    const id = basename(dir);
    const child = spawn(
      process.execPath,
      [
        "src/record.js", name, String(interval), quality,
        ...(quality === "none" ? ["--preview-minutes=" + (config.previewMinutes ?? 10)] : []),
        ...(config.adaptive ? ["--adaptive"] : []),
      ],
      {
        env: { ...process.env, LIVE_RECORDER_DIR: dir },
        stdio: ["ignore", "inherit", "inherit", "ipc"],
      },
    );
    const job = { ...config, child, stopping: false, id };
    jobs.set(key, job);
    child.on("message", (message) => {
      if (message?.part) job.id = message.part;
    });
    console.log("Đang kết nối @" + name);
    child.once("error", () => interrupted.add(id));
    child.once("close", (code) => {
      if (code !== 0) interrupted.add(id);
      jobs.delete(key);
      console.log("Kết thúc @" + name);
      if (stopping && !jobs.size) shutdown();
      const plan = plans.get(key);
      if (plan) {
        plan.status = code === 0 ? "waiting" : "retry";
        plan.next = Date.now() + 60000;
      }
    });
    return { id };
  }
  function add(config) {
    plans.set(config.name.toLowerCase(), {
      config,
      status: "waiting",
      next: 0,
    });
  }
  async function probe(key, plan) {
    plan.status = "checking";
    try {
      const { isLive } = await import("./probe.js");
      const live = await isLive(plan.config.name);
      const { end, mode } = plan.config;
      if (stopping || plans.get(key) !== plan || (end && Date.now() >= end))
        return;
      plan.status = "waiting";
      if (live) {
        record(plan.config);
        if (mode === "timer") remove(key);
      }
    } catch {
      plan.status = "retry";
    } finally {
      plan.next = Date.now() + 60000;
    }
  }
  function tick() {
    const now = Date.now();
    if (dirty) {
      try {
        save();
      } catch {
        /* Recording and stop controls must remain available. */
      }
    }
    for (const job of jobs.values()) if (job.end && now >= job.end) stop(job);
    for (const [key, plan] of plans) {
      const { start, end } = plan.config;
      if (end && now >= end) remove(key);
      else if (
        !jobs.has(key) &&
        now >= start &&
        now >= plan.next &&
        plan.status !== "checking"
      )
        void probe(key, plan);
    }
  }
  function shutdown() {
    if (!stopping) {
      stopping = true;
      clearInterval(timer);
      console.log("Đang dừng bộ ghi và lưu các phiên…");
      for (const job of jobs.values()) stop(job);
    }
    if (!jobs.size && server.listening) server.close(() => process.exit(0));
  }
  function handle(command, data) {
    if (command === "list")
      return {
        online: !stopping,
        supportsAdaptive: true,
        jobs: [...jobs.values()].map(({ child, ...job }) => job),
        interrupted: [...interrupted],
        plans: [...plans].map(([key, p]) => ({
          ...p.config,
          status: jobs.has(key) ? "recording" : p.status,
        })),
      };
    if (stopping) return { error: "Bộ ghi đang dừng" };
    if (command === "stop") {
      const job = [...jobs.values()].find((j) => j.id === data);
      if (!job) return { error: "Phiên đã kết thúc" };
      remove(job.name.toLowerCase());
      stop(job);
      return {};
    }
    if (command === "cancel") {
      remove(data.toLowerCase());
      return {};
    }
    if (command === "updateAuto") {
      const key = data.name.toLowerCase();
      if (jobs.has(key)) return { error: "Kênh này đang được ghi" };
      const plan = plans.get(key);
      if (plan?.config.mode !== "auto" || data.mode !== "auto")
        return { error: "Kênh không còn bật tự ghi" };
      const previous = plan.config;
      const { quality, interval, previewMinutes, end, adaptive } = data;
      plan.config = { ...previous, quality, interval, previewMinutes, end, adaptive };
      try {
        save();
      } catch {
        plan.config = previous;
        throw Error("Không lưu được cấu hình tự ghi");
      }
      return {};
    }
    if (command !== "start") throw Error("Lệnh không hợp lệ");
    const key = data.name.toLowerCase();
    if (jobs.has(key) || plans.has(key))
      return { error: "Kênh này đang ghi hoặc đã có lịch" };
    if (data.mode === "now") return record(data);
    add(data);
    try {
      save();
    } catch {
      plans.delete(key);
      throw Error("Không lưu được lịch ghi");
    }
    return {};
  }
  const server = createServer((client) => {
    client.on("error", () => client.destroy());
    const lines = createInterface({ input: client });
    lines.on("error", () => client.destroy());
    lines.on("line", (line) => {
      try {
        const { command, data } = JSON.parse(line);
        client.write(JSON.stringify(handle(command, data)) + "\n");
      } catch (error) {
        client.write(JSON.stringify({ error: error.message }) + "\n");
      }
    });
  });
  if (existsSync(socket)) {
    const current = await requestManager("list");
    if (!current.unavailable)
      throw Error("Bộ ghi đã chạy trong terminal khác.");
    // Only remove a stale socket after a refused connection.
    if (existsSync(socket)) unlinkSync(socket);
  }
  server.listen(socket);
  await once(server, "listening");
  if (existsSync(file))
    for (const config of JSON.parse(readFileSync(file, "utf8"))) add(config);
  const timer = setInterval(tick, 1000);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
    process.on(signal, shutdown);
  console.log("Bộ ghi sẵn sàng. Nhấn Ctrl+C để dừng và lưu các phiên.");
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  await runManager().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
