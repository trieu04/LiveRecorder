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
import { basename, dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { LiveChecks, readChecks, saveChecks } from "./live-checks.js";
import { readSavedChannels } from "./saved-channels.js";
import { currentDisk, indexSessions, recordingRoot } from "./storage.js";
import { Ingester, openEvents } from "./db/events.js";
import { base, dataDir, dataPath, socketPath } from "./paths.js";
import { localNode } from "./node.js";

// Saved channels are checked in rounds: on request, or every 15-20 minutes so
// badges never get too old. An open or background page costs no requests.
const roundEvery = [15 * 60 * 1000, 20 * 60 * 1000];
const roundGap = 3000;
const roundJitter = 1000;
// A channel checked this recently, e.g. by its auto plan, is not asked again.
const recentCheck = 60 * 1000;
// Live recordings are copied into events.sqlite this often.
const ingestEvery = 10 * 1000;
const file = dataPath("plans.json");

// One local manager owns the children even across web server restarts.
export const offlineMessage =
  "Bộ ghi chưa chạy. Mở terminal riêng và chạy pnpm run recorder.";

// A short connection per command lets the web server survive recorder restarts.
export async function requestManager(command, data) {
  const client = createConnection(socketPath());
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
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const node = localNode();
  const socket = socketPath();
  let ingester = null;
  try {
    ingester = new Ingester(openEvents(), node.id);
  } catch (error) {
    // Recording never depends on the database.
    console.warn("Không mở được database sự kiện:", error.message);
  }
  let nextIngest = 0;
  const checks = new LiveChecks(readChecks());
  // LIVE state is separate from recording: one answer per channel, shared by
  // auto plans and saved channels, so a channel never costs two requests.
  const lives = new Map();
  let round = null;
  let nextRound = 0;
  let pendingChecks = 0;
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
    const { name, interval, quality } = config;
    const disk = config.disk ?? currentDisk();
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
        join(base, "src/record.js"), name, String(interval), quality,
        ...(quality === "none" ? ["--preview-minutes=" + (config.previewMinutes ?? 10)] : []),
        ...(config.adaptive ? ["--adaptive"] : []),
      ],
      {
        env: { ...process.env, LIVE_RECORDER_DIR: dir },
        stdio: ["ignore", "inherit", "inherit", "ipc"],
      },
    );
    const job = { ...config, child, stopping: false, id, dir, disk };
    // Folders of this job: one more each time adaptive quality rotates.
    const parts = [dir];
    jobs.set(key, job);
    child.on("message", (message) => {
      if (!message?.part) return;
      job.id = message.part;
      parts.push(join(dirname(dir), message.part));
      job.dir = parts.at(-1);
      ingester?.add(parts.at(-2), { disk });
    });
    console.log("Đang kết nối @" + name);
    child.once("error", () => interrupted.add(id));
    child.once("close", (code) => {
      if (code !== 0) interrupted.add(id);
      jobs.delete(key);
      // summary.json of every part is written before the child exits.
      for (const part of parts) ingester?.add(part, { disk, close: true });
      // The recording knew the room was on air; after it, the state is unknown.
      lives.delete(key);
      console.log("Kết thúc @" + name);
      if (stopping && !jobs.size) shutdown();
      const plan = plans.get(key);
      if (plan) {
        plan.status = code === 0 ? "waiting" : "retry";
        plan.config.lastCheck = Date.now();
        dirty = true;
      }
    });
    return { id };
  }
  function add(config) {
    plans.set(config.name.toLowerCase(), {
      config,
      status: "waiting",
    });
  }
  async function probe(key, plan) {
    pendingChecks++;
    plan.status = "checking";
    try {
      const { liveNow } = await import("./probe.js");
      const live = await liveNow(plan.config.name);
      lives.set(key, { live, checkedAt: Date.now() });
      const { end, mode } = plan.config;
      if (stopping || plans.get(key) !== plan || (end && Date.now() >= end))
        return;
      plan.status = "waiting";
      // A plan added during a manual recording waits until that job ends.
      if (live && !jobs.has(key)) {
        record(plan.config);
        if (mode === "timer") remove(key);
      }
    } catch {
      plan.status = "retry";
    } finally {
      pendingChecks--;
    }
  }
  function tick() {
    const now = Date.now();
    for (const job of jobs.values()) if (job.end && now >= job.end) stop(job);
    for (const [key, plan] of plans) {
      if (plan.config.end && now >= plan.config.end) remove(key);
    }
    if (now >= nextRound) checkSaved();
    if (ingester && now >= nextIngest) {
      nextIngest = now + ingestEvery;
      for (const job of jobs.values()) ingester.add(job.dir, { disk: job.disk });
    }
    const next = !pendingChecks && checks.take(plans, jobs, now);
    if (next) {
      dirty = true;
      void probe(...next);
    } else if (round && !pendingChecks && now >= round.nextAt) void probeSaved();
    if (dirty) {
      try {
        save();
      } catch {
        /* Recording and stop controls must remain available. */
      }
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
  // Starts a round over all saved channels, or adds names to the running one.
  function checkSaved(names) {
    const now = Date.now();
    let list = names;
    if (!list) {
      nextRound = now + roundEvery[0] + Math.random() * (roundEvery[1] - roundEvery[0]);
      try {
        list = readSavedChannels() ?? [];
      } catch {
        list = [];
      }
    }
    const due = list.map((name) => name.toLowerCase()).filter((key) =>
      !jobs.has(key) && !(now - (lives.get(key)?.checkedAt ?? -Infinity) < recentCheck));
    if (!due.length) return;
    round ??= { queue: [], total: 0, done: 0, nextAt: now };
    for (const key of due)
      if (!round.queue.includes(key)) {
        round.queue.push(key);
        round.total++;
      }
  }
  async function probeSaved() {
    const current = round;
    const key = current.queue.shift();
    pendingChecks++;
    let wait = roundGap + (Math.random() * 2 - 1) * roundJitter;
    try {
      const { liveNow } = await import("./probe.js");
      lives.set(key, { live: await liveNow(key), checkedAt: Date.now() });
    } catch {
      // Errors are often rate limits, so the rest of the round slows down.
      wait = 30000;
    } finally {
      pendingChecks--;
      current.done++;
      current.nextAt = Date.now() + wait;
      if (!current.queue.length && round === current) round = null;
    }
  }
  function handle(command, data) {
    if (command === "list")
      return {
        lives: Object.fromEntries(lives),
        liveRound: {
          running: !!round,
          done: round?.done ?? 0,
          total: round?.total ?? 0,
          nextAt: nextRound,
        },
        online: !stopping,
        node: { id: node.id, name: node.name, role: node.role },
        supportsAdaptive: true,
        checks: checks.settings,
        jobs: [...jobs.values()].map(({ child, ...job }) => job),
        interrupted: [...interrupted],
        plans: [...plans].map(([key, p]) => ({
          ...p.config,
          status: jobs.has(key) ? "recording" : p.status,
        })),
      };
    if (stopping) return { error: "Bộ ghi đang dừng" };
    if (command === "checkSaved") {
      const names = Array.isArray(data?.names)
        ? data.names.filter((name) => typeof name === "string" && /^\w[\w.]{0,63}$/.test(name))
        : undefined;
      checkSaved(names);
      return {};
    }
    if (command === "checks") {
      checks.settings = saveChecks(data);
      return checks.settings;
    }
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
    if (plans.has(key)) return { error: "Kênh này đã có lịch" };
    if (jobs.has(key) && data.mode === "now") return { error: "Kênh này đang được ghi" };
    if (data.mode === "now") return record(data);
    // Only a newly enabled auto plan bypasses the shared queue.
    if (data.mode === "auto") data.lastCheck = Date.now();
    add(data);
    try {
      save();
    } catch {
      plans.delete(key);
      throw Error("Không lưu được lịch ghi");
    }
    if (data.mode === "auto" && !jobs.has(key)) {
      checks.started(data.lastCheck);
      void probe(key, plans.get(key));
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
  for (const { config } of plans.values())
    if (config.lastCheck) checks.last = Math.max(checks.last, config.lastCheck);
  // Catch up on sessions written while the recorder was off. The first run
  // reads every old session; batches yield so controls stay responsive.
  if (ingester)
    for (const { dir, disk } of indexSessions().values()) ingester.add(dir, { disk, close: true });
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
