import { spawn } from "node:child_process";
import { once } from "node:events";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, unlinkSync } from "node:fs";
import { createServer, createConnection } from "node:net";
import { basename, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { LiveChecks, readChecks, saveChecks } from "./live-checks.js";
import { readSavedChannels } from "./saved-channels.js";
import { configure, currentDisk, indexSessions, recordingRoot, storage } from "./storage.js";
import { readRecordingSettings, saveRecordingSettings } from "./recording-settings.js";
import { parseInterval, prepare } from "./media.js";
import { Ingester, ingestSystem, openEvents } from "./db/events.js";
import { bumpRev, isVideo, nodeBadge, plans as allPlans, setRuntime } from "./db/state.js";
import { Hub, startSyncServer } from "./sync/server.js";
import { SyncClient } from "./sync/client.js";
import { timing } from "./sync/timing.js";
import { change, exportLegacy, stateDb } from "./shared-state.js";
import { systemEvent, systemFile } from "./system-events.js";
import { compressInteractions } from "./interactions.js";
import { base, dataDir, dataPath, socketPath } from "./paths.js";
import { localNode, writeNode } from "./node.js";
import { randomBytes } from "node:crypto";
import { startMediaGateway } from "./media-gateway.js";
import { startTunnels } from "./tunnel.js";

// Saved channels are checked in rounds: on request, or every 15-20 minutes so
// badges never get too old. An open or background page costs no requests.
const roundEvery = [15 * 60 * 1000, 20 * 60 * 1000];
const roundGap = 3000;
const roundJitter = 1000;
// A channel checked this recently, e.g. by its auto plan, is not asked again.
const recentCheck = 60 * 1000;
// Live recordings are copied into events.sqlite this often.
const ingestEvery = 10 * 1000;
// Plans edited elsewhere (another machine, the primary) are picked up this often.
const reloadEvery = 5 * 1000;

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

// Record now, or turn on auto recording for the next LIVE.
export function recordMode(params) {
  const mode = params.get("when") ?? "now";
  if (!["now", "auto"].includes(mode)) throw Error("Chọn Ghi ngay hoặc Tự động");
  return mode;
}

async function runManager() {
  const jobs = new Map();
  const plans = new Map();
  const interrupted = new Set();
  process.chdir(base);
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  let node = localNode();
  // The token another machine's web needs to read this machine's media.
  if (!node.mediaToken) node = writeNode({ ...node, mediaToken: randomBytes(32).toString("base64url") });
  const socket = socketPath();
  const mediaSocket = node.mediaSocket || socketPath("media.sock");
  const db = stateDb();
  let ingester = null;
  try {
    ingester = new Ingester(openEvents(), node.id);
  } catch (error) {
    // Recording never depends on the database.
    console.warn("Không mở được database sự kiện:", error.message);
  }
  let nextIngest = 0;
  let nextReload = 0;
  let nextBalance = 0;
  // The first daily copy of state.sqlite a minute after start.
  let nextBackup = Date.now() + timing.firstBackup;
  let hub = null;
  let client = null;
  let tunnels = new Map();
  const tunnelStatus = () => [...tunnels.values()].map((t) => t.status());
  // Consecutive failed LIVE checks, reported so the primary can spare this IP.
  let checkErrors = 0;
  let checkErrorAt = 0;
  const ownRow = () => db.get("SELECT * FROM nodes WHERE id = ?", node.id);
  // Hard limits on parallel recordings, one for data-only and one for video;
  // a standalone machine has none.
  const limit = (column) => (node.role === "standalone" ? Infinity : ownRow()?.[column] ?? Infinity);
  const maxJobs = () => limit("max_jobs");
  const maxVideo = () => limit("max_video");
  const running = (video) => [...jobs.values()].filter((j) => isVideo(j.quality) === video).length;
  const full = (quality) => {
    const video = isVideo(quality);
    return running(video) >= (video ? maxVideo() : maxJobs());
  };
  const finite = (n) => (Number.isFinite(n) ? n : null);
  const preparing = new Set();
  const checks = new LiveChecks(readChecks());
  // LIVE state is separate from recording: one answer per channel, shared by
  // auto plans and saved channels, so a channel never costs two requests.
  const lives = new Map();
  let round = null;
  let nextRound = 0;
  let pendingChecks = 0;
  let stopping = false;
  // Plans live in state.sqlite; only the runtime part (last check, storage) is
  // written on every change. A busy database must not stop recordings.
  let dirty = false;
  const save = () => {
    db.transaction(() => {
      for (const [key, { config, status }] of plans)
        setRuntime(db, key, { status, lastCheck: config.lastCheck, disk: config.disk, folder: config.folder });
    });
    dirty = false;
  };
  function remove(key) {
    if (!plans.delete(key)) return;
    try {
      change("plan", key, "delete", { owner: node.id });
    } catch (error) {
      // Moved to another machine meanwhile: it is no longer ours anyway.
      if (!error.rows) console.warn("Không xóa được lịch @" + key + ":", error.message);
    }
  }
  // Brings the in-memory plans in line with state.sqlite. Runtime values in
  // memory are newer than the stored ones, so they are kept.
  function reload() {
    let list;
    try {
      list = allPlans(db, node.id);
    } catch {
      return;
    }
    const seen = new Set();
    for (const config of list) {
      seen.add(config.name);
      const plan = plans.get(config.name);
      if (!plan) {
        plans.set(config.name, { config, status: "waiting" });
        if (config.lastCheck) checks.last = Math.max(checks.last, config.lastCheck);
        continue;
      }
      const { lastCheck, disk, folder } = plan.config;
      plan.config = { ...config, lastCheck: lastCheck ?? config.lastCheck, disk: disk ?? config.disk, folder: folder ?? config.folder };
    }
    for (const key of plans.keys())
      if (!seen.has(key)) {
        // Another machine owns it now. A running recording finishes normally.
        plans.delete(key);
        systemEvent("planLost", { channel: key });
        console.log("Lịch @" + key + " đã chuyển sang máy khác");
      }
  }
  function stop(job) {
    if (!job.stopping) {
      job.stopping = true;
      job.child.kill("SIGINT");
    }
  }
  function record(config) {
    if (full(config.quality)) {
      systemEvent("noCapacity", { channel: config.name, jobs: jobs.size });
      return {
        error: isVideo(config.quality)
          ? `Máy này đã ghi đủ ${maxVideo()} kênh có hình.`
          : `Máy này đã ghi đủ ${maxJobs()} kênh dữ liệu.`,
      };
    }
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
    const job = { ...config, child, stopping: false, id, dir, disk, started: Date.now() };
    // Folders of this job: one more each time adaptive quality rotates.
    const parts = [dir];
    jobs.set(key, job);
    systemEvent("recordStart", { channel: key, folder: id, quality, ...(config.takeover ? { takeover: config.takeover.from } : {}) });
    child.on("message", (message) => {
      if (message?.system?.type)
        systemEvent(message.system.type, { ...message.system.data, channel: key, folder: job.id });
      // Connected to the room: it is on air, whatever an older check said.
      if (message?.connected) {
        job.connected = true;
        lives.set(key, { live: true, checkedAt: Date.now() });
      }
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
      systemEvent("recordEnd", { channel: key, folder: job.id, code });
      // summary.json of every part is written before the child exits.
      for (const part of parts) ingester?.add(part, { disk, close: true });
      // record.js packs each part itself; this covers a child that was killed.
      for (const part of parts) compressInteractions(part).catch(() => {});
      // A secondary sends the finished session to the primary right away.
      ingester?.running?.finally(() => client?.kick());
      // Stopped by hand while connected: only the recording ended, the room
      // is still on air. Otherwise (stream end, lost connection) it is unknown.
      if (job.stopping && job.connected) lives.set(key, { live: true, checkedAt: Date.now() });
      else lives.delete(key);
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
  // owner: this machine, another one, or "" to let the primary choose.
  function add(config, owner = node.id) {
    const key = config.name.toLowerCase();
    const { disk, folder, lastCheck, ...shared } = config;
    const { rows } = change("plan", key, "create", { ...shared, home: owner, owner });
    const placed = rows?.[0]?.row?.owner ?? owner;
    if (placed !== node.id) return placed;
    plans.set(key, { config: { ...config, name: key, home: node.id, owner: node.id }, status: "waiting" });
    save();
    return placed;
  }
  // The owner of a plan found its channel LIVE but is full: ask the primary
  // to move the plan to a machine with room.
  async function handoff(key, check) {
    const plan = plans.get(key);
    try {
      const { to } = hub
        ? hub.handoff(key, node.id, check)
        : client?.online
          ? await client.request("/sync/handoff", { method: "POST", body: { name: key, check } })
          : { to: null };
      if (to) {
        plans.delete(key);
        console.log(`Máy đã đủ phiên, chuyển lịch @${key} sang máy khác`);
      } else if (plan) plan.status = "full";
    } catch {
      if (plan) plan.status = "full";
    }
  }
  async function probe(key, plan) {
    pendingChecks++;
    plan.status = "checking";
    try {
      const { liveNow } = await import("./probe.js");
      const live = await liveNow(plan.config.name);
      lives.set(key, { live, checkedAt: Date.now() });
      checkErrors = 0;
      systemEvent("check", { channel: key, live, plan: plan.config.mode });
      if (stopping || plans.get(key) !== plan) return;
      plan.status = "waiting";
      // A plan added during a manual recording waits until that job ends.
      if (live && !jobs.has(key)) {
        if (full(plan.config.quality)) return void handoff(key, lives.get(key));
        record(plan.config);
      }
    } catch (error) {
      plan.status = "retry";
      checkErrors++;
      checkErrorAt = Date.now();
      systemEvent("checkError", { channel: key, error: error.message });
    } finally {
      pendingChecks--;
    }
  }
  function tick() {
    const now = Date.now();
    // A secondary runs saved-channel rounds only when asked: the primary
    // splits them between machines.
    if (now >= nextRound && node.role !== "secondary") checkSaved();
    if (hub && now >= nextBackup) {
      nextBackup = now + timing.backup;
      try {
        backup();
      } catch (error) {
        console.warn("Không sao lưu được state.sqlite:", error.message);
      }
    }
    if (hub && now >= nextBalance) {
      nextBalance = now + Math.min(timing.status, 5000);
      try {
        hub.rebalance();
      } catch (error) {
        console.warn("Không phân lại lịch:", error.message);
      }
    }
    if (ingester && now >= nextIngest) {
      nextIngest = now + ingestEvery;
      for (const job of jobs.values()) ingester.add(job.dir, { disk: job.disk });
      try {
        ingestSystem(ingester.db, node.id, systemFile());
      } catch {
        /* Retried on the next pass. */
      }
    }
    if (now >= nextReload) {
      nextReload = now + reloadEvery;
      reload();
      publishMediaToken();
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
  // The primary hands this machine's media token to the web through its api.
  // A secondary's own row arrives with the first pull, so this retries.
  function publishMediaToken() {
    const row = ownRow();
    if (!row || row.media_token === node.mediaToken) return;
    try {
      change("node", node.id, "set", { media_token: node.mediaToken });
    } catch (error) {
      console.warn("Không lưu được media_token:", error.message);
    }
  }
  // Primary: one copy of the shared data per day, the last 7 kept.
  // events.sqlite needs none; it is rebuilt from archive/.
  function backup() {
    const dir = dataPath("backups");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const file = join(dir, "state-" + new Date().toISOString().slice(0, 10) + ".sqlite");
    if (!existsSync(file)) {
      db.exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`);
      chmodSync(file, 0o600);
    }
    const copies = readdirSync(dir).filter((f) => /^state-\d{4}-\d\d-\d\d\.sqlite$/.test(f)).sort();
    for (const old of copies.slice(0, -7)) rmSync(join(dir, old), { force: true });
  }
  function shutdown() {
    if (!stopping) {
      stopping = true;
      clearInterval(timer);
      // Stopped on purpose: the primary must not take these recordings over.
      client?.leave();
      client?.stop();
      syncServer?.close();
      syncServer?.closeAllConnections?.();
      syncServer?.unix?.close();
      syncServer?.unix?.closeAllConnections?.();
      media?.close();
      media?.closeAllConnections?.();
      for (const tunnel of tunnels.values()) tunnel.stop();
      console.log("Đang dừng bộ ghi và lưu các phiên…");
      for (const job of jobs.values()) stop(job);
    }
    if (!jobs.size && server.listening) server.close(() => process.exit(0));
  }
  // A round over saved channels. The primary splits it between online
  // machines; a secondary asks the primary, or checks alone when offline.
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
    if (hub) return hub.splitChecks(list.map((name) => name.toLowerCase()), recentCheck);
    if (client?.online && !names) {
      client.request("/sync/check", { method: "POST", body: {} }).catch(() => localRound(list));
      return {};
    }
    return localRound(list);
  }
  // Starts a local round, or adds names to the running one.
  function localRound(list) {
    const now = Date.now();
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
      const live = await liveNow(key);
      lives.set(key, { live, checkedAt: Date.now() });
      checkErrors = 0;
      systemEvent("check", { channel: key, live });
    } catch (error) {
      checkErrors++;
      checkErrorAt = Date.now();
      systemEvent("checkError", { channel: key, error: error.message });
      // Errors are often rate limits, so the rest of the round slows down.
      wait = 30000;
    } finally {
      pendingChecks--;
      current.done++;
      current.nextAt = Date.now() + wait;
      if (!current.queue.length && round === current) round = null;
    }
  }
  // Reported to the primary every 15 seconds, and used for its own load.
  function status() {
    return {
      // Enough to start the same recording elsewhere if this machine goes quiet.
      jobs: [...jobs.values()].map((j) => ({
        name: j.name.toLowerCase(), channel: j.name, id: j.id, quality: j.quality, mode: j.mode,
        interval: j.interval, adaptive: !!j.adaptive, previewMinutes: j.previewMinutes ?? null, started: j.started,
        ...(j.takeover ? { takeover: j.takeover } : {}),
      })),
      plans: [...plans].map(([key, p]) => ({ name: key, status: jobs.has(key) ? "recording" : p.status })),
      lives: Object.fromEntries(lives),
      checkErrors,
      checkErrorAt,
      local: localSettings(),
      tunnels: tunnelStatus(),
      // For the web on the Mac: where to forward to read this machine's media.
      mediaSocket: resolve(mediaSocket),
    };
  }
  // This machine's own settings, shown and edited on the web of another one.
  function localSettings() {
    try {
      const { disk, options } = storage();
      return {
        defaults: readRecordingSettings().defaults,
        checks: checks.settings,
        storage: { disk, options: options.map(({ name, folder, free, online }) => ({ name, folder, free: free ?? null, online })) },
        preparing: [...preparing],
      };
    } catch {
      return null;
    }
  }
  // Newest answer per channel from every machine.
  function mergedLives() {
    const merged = { ...(hub ? hub.lives() : client?.view?.lives ?? {}) };
    for (const [key, value] of lives)
      if (!merged[key] || merged[key].checkedAt <= value.checkedAt) merged[key] = { ...value, node: node.id };
    return merged;
  }
  function nodeLoad() {
    if (hub) return hub.load();
    if (client) {
      const list = client.view?.nodes ?? [];
      // This machine's own numbers are always current, even offline.
      const seen = list.find((n) => n.id === node.id);
      const own = { id: node.id, name: node.name, role: "secondary", maxJobs: ownRow()?.max_jobs ?? null,
        label: seen?.label ?? nodeBadge(ownRow() ?? node, list.length).label,
        color: seen?.color ?? nodeBadge(ownRow() ?? node, list.length).color,
        maxVideo: ownRow()?.max_video ?? null, online: true, jobs: running(false), videoJobs: running(true),
        recording: [...jobs.keys()], plans: plans.size, local: localSettings(), videoPriority: ownRow()?.video_priority ?? 1 };
      return [...list.filter((n) => n.id !== node.id), own];
    }
    return [];
  }
  // HLS for a finished video, asked from the web of another machine.
  function prepareSession(id, interval = 30) {
    if (typeof id !== "string" || !/^\w[\w.]*-\d{4}-\d\d-\d\dT[\d.-]+Z-\w{6}$/.test(id)) return { error: "Phiên không hợp lệ" };
    const dir = indexSessions().get(id)?.dir;
    if (!dir || !existsSync(join(dir, "video.mkv"))) return { error: "Không có video của phiên này trên máy" };
    if ([...jobs.values()].some((j) => j.id === id) || preparing.has(id)) return { error: "Phiên đang ghi hoặc đang xử lý" };
    let seconds;
    try {
      seconds = parseInterval(String(interval));
    } catch (error) {
      return { error: error.message };
    }
    preparing.add(id);
    prepare(dir, seconds)
      .catch((error) => systemEvent("prepareError", { folder: id, error: error.message }))
      .finally(() => preparing.delete(id));
    return {};
  }
  function setLocal(key, value) {
    try {
      return applyLocal(key, value);
    } catch (error) {
      return { error: error.message };
    }
  }
  function applyLocal(key, value) {
    if (key === "defaults") return saveRecordingSettings({ defaults: value }).defaults;
    if (key === "checks") return (checks.settings = saveChecks(value));
    if (key === "storage") {
      const disk = String(value?.disk ?? "");
      if (!storage().options.some((o) => o.name === disk && o.online)) return { error: "Không thể dùng ổ này" };
      configure(disk, value?.folder ?? null);
      return {};
    }
    return { error: "Cài đặt không hợp lệ" };
  }
  // Commands sent by the primary (or by itself when it picked this machine).
  function runCommand(command) {
    if (stopping) return { error: "Bộ ghi đang dừng" };
    if (command.type === "start") {
      const key = command.config.name.toLowerCase();
      if (jobs.has(key)) return { error: "Kênh này đang được ghi" };
      return record(command.config);
    }
    if (command.type === "stop") {
      const job = [...jobs.values()].find((j) => j.id === command.id || j.name.toLowerCase() === command.name);
      if (job) stop(job);
      return {};
    }
    if (command.type === "checkSaved") {
      localRound((command.names ?? []).filter((name) => typeof name === "string" && /^\w[\w.]{0,63}$/.test(name)));
      return {};
    }
    if (command.type === "prepare") return prepareSession(command.id, command.interval);
    if (command.type === "setLocal") return setLocal(command.key, command.value);
    if (command.type === "recordPlan") {
      reload();
      const key = command.name;
      const plan = plans.get(key);
      if (!plan || jobs.has(key)) return {};
      if (command.check?.live) lives.set(key, { live: true, checkedAt: command.check.checkedAt ?? Date.now() });
      // Taking over from a machine that went quiet: maybe data only when no
      // video slot was free, and marked so the web shows it.
      return record({
        ...plan.config,
        ...(command.quality ? { quality: command.quality } : {}),
        ...(command.takeover ? { takeover: command.takeover } : {}),
      });
    }
    return { error: "Lệnh không hợp lệ" };
  }
  const machines = () => new Map(nodeLoad().map((n) => [n.id, n]));
  function planRow(key) {
    return db.get("SELECT * FROM plans WHERE name = ? AND deleted = 0", key);
  }
  async function handle(command, data) {
    if (command === "list") {
      const load = machines();
      const reports = hub ? new Map(hub.members().map((n) => [n.id, hub.report(n.id)])) : new Map();
      return {
        lives: mergedLives(),
        liveRound: {
          running: !!round,
          done: round?.done ?? 0,
          total: round?.total ?? 0,
          nextAt: nextRound,
        },
        online: !stopping,
        node: { id: node.id, name: node.name, role: node.role, maxJobs: finite(maxJobs()), maxVideo: finite(maxVideo()),
          ...(load.get(node.id) ? { label: load.get(node.id).label, color: load.get(node.id).color } : nodeBadge(ownRow() ?? node)) },
        sync: hub ? { role: "primary", online: true } : client?.info() ?? null,
        tunnels: tunnelStatus(),
        nodes: [...load.values()],
        // Recordings running on other machines, for the channel list.
        remoteJobs: [...load.values()].filter((n) => n.id !== node.id)
          .flatMap((n) => n.recording.map((name) => ({ name, node: n.id, nodeName: n.name }))),
        // Recordings one machine took over from another that went quiet.
        takeovers: hub ? hub.takeovers() : client?.view?.takeovers ?? [],
        supportsAdaptive: true,
        checks: checks.settings,
        jobs: [...jobs.values()].map(({ child, ...job }) => job),
        interrupted: [...interrupted],
        plans: allPlans(db).map((config) => {
          const local = plans.get(config.name);
          const own = config.owner === node.id;
          const remote = reports.get(config.owner)?.plans?.find((p) => p.name === config.name)?.status;
          return {
            ...config,
            ...(local ? { lastCheck: local.config.lastCheck } : {}),
            ownerName: load.get(config.owner)?.name ?? null,
            status: own ? (jobs.has(config.name) ? "recording" : local?.status ?? "waiting")
              : config.owner ? remote ?? "elsewhere" : "assigning",
          };
        }),
      };
    }
    if (stopping) return { error: "Bộ ghi đang dừng" };
    if (command === "checkSaved") {
      const names = Array.isArray(data?.names)
        ? data.names.filter((name) => typeof name === "string" && /^\w[\w.]{0,63}$/.test(name))
        : undefined;
      checkSaved(names);
      return {};
    }
    // A command for one machine from the web: prepare, setLocal, checkSaved.
    if (command === "remote") {
      const { node: to, command: cmd } = data ?? {};
      if (!["prepare", "setLocal", "checkSaved"].includes(cmd?.type)) return { error: "Lệnh không hợp lệ" };
      if (to === node.id) return runCommand(cmd) ?? {};
      if (hub) {
        if (!hub.members().some((n) => n.id === to)) return { error: "Không tìm thấy máy" };
        if (!hub.online(to)) return { error: "Máy đó đang ngoại tuyến" };
        return { ...hub.send(to, cmd), queued: true };
      }
      if (!client?.online) return { error: "Mất kết nối máy chính" };
      return { ...(await client.request("/sync/command", { method: "POST", body: { node: to, command: cmd } })), queued: true };
    }
    if (command === "checks") {
      checks.settings = saveChecks(data);
      return checks.settings;
    }
    if (command === "stop") {
      const job = [...jobs.values()].find((j) => j.id === data);
      if (job) {
        remove(job.name.toLowerCase());
        stop(job);
        return {};
      }
      // A recording on another machine, stopped through the primary.
      const remote = typeof data === "object" ? data : null;
      if (!remote?.node || !remote.name) return { error: "Phiên đã kết thúc" };
      const key = remote.name.toLowerCase();
      const row = planRow(key);
      if (row) change("plan", key, "delete", { owner: row.owner });
      if (hub) hub.send(remote.node, { type: "stop", name: key });
      else if (client?.online) await client.request("/sync/command", { method: "POST", body: { node: remote.node, command: { type: "stop", name: key } } });
      else return { error: "Mất kết nối máy chính" };
      return {};
    }
    if (command === "cancel") {
      const key = data.toLowerCase();
      if (plans.has(key)) remove(key);
      else {
        const row = planRow(key);
        if (row) change("plan", key, "delete", { owner: row.owner });
      }
      return {};
    }
    if (command === "transfer") {
      const key = data.name.toLowerCase();
      const row = planRow(key);
      if (!row) return { error: "Kênh không còn lịch" };
      if (row.owner === data.to) return {};
      const target = machines().get(data.to);
      if (!target) return { error: "Không tìm thấy máy" };
      if (isVideo(row.quality) && !target.maxVideo) return { error: `${target.name} không ghi kênh có hình.` };
      change("plan", key, "transfer", { from: row.owner, to: data.to, home: true });
      reload();
      return {};
    }
    if (command === "updateAuto") {
      const key = data.name.toLowerCase();
      if (jobs.has(key)) return { error: "Kênh này đang được ghi" };
      const plan = plans.get(key);
      const row = planRow(key);
      if ((plan ? plan.config.mode : row?.mode) !== "auto" || data.mode !== "auto")
        return { error: "Kênh không còn bật tự ghi" };
      const { quality, interval, previewMinutes, adaptive } = data;
      try {
        change("plan", key, "set", { quality, interval, previewMinutes, adaptive, owner: row?.owner ?? node.id });
      } catch (error) {
        throw Error(error.rows ? error.message : "Không lưu được cấu hình tự ghi");
      }
      if (plan) plan.config = { ...plan.config, quality, interval, previewMinutes, adaptive };
      return {};
    }
    if (command !== "start") throw Error("Lệnh không hợp lệ");
    const key = data.name.toLowerCase();
    // node: a machine picked on the web, "auto" (or nothing) to choose by load.
    const wanted = data.node && data.node !== "auto" ? data.node : null;
    if (wanted && !machines().has(wanted) && wanted !== node.id) return { error: "Không tìm thấy máy" };
    const { node: _, ...config } = data;
    if (planRow(key) || plans.has(key)) return { error: "Kênh này đã có lịch" };
    if (config.mode === "now") {
      if (jobs.has(key)) return { error: "Kênh này đang được ghi" };
      if (hub) {
        const to = wanted ?? hub.choose(config) ?? node.id;
        if (to !== node.id) {
          if (!hub.online(to)) return { error: "Máy đã chọn đang ngoại tuyến" };
          hub.send(to, { type: "start", config: { ...config, disk: undefined, folder: undefined } });
          return { node: to, nodeName: machines().get(to)?.name };
        }
      } else if (client?.online && wanted !== node.id) {
        const { node: to } = await client.request("/sync/start", {
          method: "POST", body: { config: { ...config, disk: undefined, folder: undefined }, node: wanted },
        });
        if (to !== node.id) return { node: to, nodeName: machines().get(to)?.name };
      } else if (wanted && wanted !== node.id) return { error: "Mất kết nối máy chính" };
      return record(config);
    }
    // Only a newly enabled auto plan bypasses the shared queue.
    if (config.mode === "auto") config.lastCheck = Date.now();
    // Without a machine picked: the primary chooses; an offline secondary keeps it.
    const owner = wanted ?? (hub ? hub.choose(config, { by: "plans" }) ?? node.id : client?.online ? "" : node.id);
    let placed;
    try {
      placed = add(config, owner);
    } catch (error) {
      plans.delete(key);
      throw Error(error.rows ? error.message : "Không lưu được lịch ghi");
    }
    if (placed === node.id && config.mode === "auto" && !jobs.has(key)) {
      checks.started(config.lastCheck);
      void probe(key, plans.get(key));
    }
    return placed === node.id ? {} : { node: placed || null, nodeName: machines().get(placed)?.name };
  }
  const server = createServer((client) => {
    client.on("error", () => client.destroy());
    const lines = createInterface({ input: client });
    lines.on("error", () => client.destroy());
    lines.on("line", async (line) => {
      try {
        const { command, data } = JSON.parse(line);
        client.write(JSON.stringify(await handle(command, data)) + "\n");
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
  // SSH tunnels this recorder holds itself (fd and the Mac to osv), from node.json.
  tunnels = startTunnels(node.tunnels, {
    purpose: "recorder",
    localSocket: (name) => socketPath("t-" + name + ".sock"),
    log: (s) => {
      if (s.state === "up") console.log(`Tunnel ${s.name} tới ${s.host}: đã mở (${s.mode})`);
      if (s.state === "down" && s.attempts === 1) console.error(`Tunnel ${s.name} tới ${s.host}: ${s.error}`);
      if (s.state === "invalid") console.error(`Tunnel ${s.name}: ${s.error}`);
      if (s.state === "up" || (s.state === "down" && s.attempts === 1))
        systemEvent("tunnel", { name: s.name, host: s.host, state: s.state, mode: s.mode, error: s.error ?? undefined });
    },
  });
  let syncServer = null;
  if (node.role === "primary") {
    // The primary takes recordings too, so it has a row like every machine.
    if (!ownRow())
      db.transaction(() => db.run("INSERT INTO nodes (id, name, role, max_jobs, max_video, rev) VALUES (?, ?, 'primary', 4, 2, ?)",
        node.id, node.name, bumpRev(db)));
    hub = new Hub({
      db, self: node,
      local: { status, reload, command: runCommand, checkSaved: (names) => checkSaved(names) },
    });
    // The old TCP port stays open next to the socket until every secondary
    // uses a socket tunnel; syncPort 0 in node.json closes it.
    const port = Number(process.env.LIVE_RECORDER_SYNC_PORT) || (node.syncPort === 0 ? 0 : node.syncPort || 7451);
    syncServer = startSyncServer({ db, hub, ingester, port, socket: node.syncSocket || socketPath("sync.sock") });
    syncServer.on("error", (error) => console.error("Không mở được cổng đồng bộ " + port + ":", error.message));
    syncServer.on("listening", () => console.log("Máy chính: cổng đồng bộ 127.0.0.1:" + port));
  } else if (node.role === "secondary") {
    // primary "tunnel:sync": the address of the tunnel this process holds.
    const viaTunnel = /^tunnel:/.test(node.primary ?? "") ? node.primary.slice(7) : null;
    const target = {
      ...node,
      get primary() {
        if (!viaTunnel) return node.primary;
        const url = tunnels.get(viaTunnel)?.url;
        if (!url) throw Error(tunnels.get(viaTunnel)?.error ?? "Tunnel tới máy chính chưa mở");
        return url;
      },
    };
    client = new SyncClient({ db, events: ingester?.db, node: target, status, onChanges: reload, onCommand: runCommand }).start();
  }
  let media = null;
  try {
    media = await startMediaGateway({
      socket: mediaSocket, token: () => node.mediaToken, node: { id: node.id, name: node.name },
      jobs: () => [...jobs.values()].map((j) => ({ id: j.id, name: j.name.toLowerCase(), quality: j.quality, started: j.started, dir: j.dir })),
      root: () => recordingRoot(currentDisk()),
    });
    console.log("Cổng media chỉ đọc: " + mediaSocket);
  } catch (error) {
    // Recording never depends on the media socket.
    console.warn("Không mở được cổng media:", error.message);
  }
  reload();
  publishMediaToken();
  exportLegacy(db);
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
