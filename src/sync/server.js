import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { appendFile, mkdir, rename, rm, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { setTimeout as sleep } from "node:timers/promises";
import {
  applyOp, bumpRev, changesSince, currentRev, isVideo, nodeBadge, nodes as listNodes, plans as listPlans,
} from "../db/state.js";
import { deleteRecording } from "../db/events.js";
import { compressFile } from "../interactions.js";
import { dataPath } from "../paths.js";
import { systemEvent } from "../system-events.js";
import { PROTOCOL, timing } from "./timing.js";
import { listenSocket } from "../media-gateway.js";

export const hashToken = (token) => createHash("sha256").update(token).digest("hex");
export const folderPattern = /^\w[\w.]*-\d{4}-\d\d-\d\dT[\d.-]+Z-\w{6}$/;
const nodePattern = /^[\w-]{1,64}$/;
// Files a secondary sends after a session; images go to media/ as on the recorder.
export const sessionFiles = {
  "summary.json": "summary.json",
  "music.json": "music.json",
  "interactions.jsonl.zst": "interactions.jsonl.zst",
  "avatar.jpg": "media/avatar.jpg",
  "thumbnail.jpg": "media/thumbnail.jpg",
};
// Commands one machine may send another through the primary.
export const remoteCommands = ["stop", "start", "checkSaved", "prepare", "setLocal"];
export const archiveDir = (nodeId, folder) => dataPath("archive", nodeId, ...(folder ? [folder] : []));
export const blobPath = (sha) => dataPath("blobs", sha);
// Room for one more recording of this quality: data-only and video
// recordings have separate limits.
export const fits = (n, quality) =>
  isVideo(quality) ? n.videoJobs < n.maxVideo : n.jobs < n.maxJobs;

// What the primary knows about every machine: load, LIVE answers, commands.
// Nothing here is stored; a restart rebuilds it from the next status reports.
export class Hub {
  constructor({ db, self, local }) {
    this.db = db;
    this.self = self;
    this.local = local;
    this.reports = new Map();
    this.commands = new Map();
    this.offlineSince = new Map();
    // Takeover bookkeeping, see takeover(). Rebuilt from reports after a restart.
    this.taken = new Map();
    this.waiting = new Map();
    this.stopped = new Map();
    this.returned = new Set();
  }

  report(id) {
    return id === this.self.id ? { ...this.local.status(), at: Date.now() } : this.reports.get(id);
  }

  online(id) {
    return id === this.self.id || Date.now() - (this.reports.get(id)?.at ?? 0) < timing.online;
  }

  setReport(id, body) {
    this.reports.set(id, { ...body, at: Date.now() });
    this.offlineSince.delete(id);
    // Back: recordings it had before the outage may be taken over again if it
    // goes quiet another time; a recording still waiting for room is dropped.
    for (const key of this.taken.keys()) if (key.startsWith(id + "/")) this.taken.delete(key);
    for (const key of this.waiting.keys()) if (key.startsWith(id + "/")) this.waiting.delete(key);
  }

  members() {
    return listNodes(this.db).filter((n) => !n.revoked_at && !n.id.startsWith("pending-"));
  }

  // Load of every machine as shown on the web: "osv 6/16".
  load() {
    const owned = new Map();
    for (const plan of listPlans(this.db)) owned.set(plan.owner, (owned.get(plan.owner) ?? 0) + 1);
    return this.members().map((n, i) => {
      const report = this.report(n.id);
      const online = this.online(n.id);
      return {
        id: n.id, name: n.name, role: n.role, maxJobs: n.max_jobs, maxVideo: n.max_video, online,
        ...nodeBadge(n, i),
        videoPriority: n.video_priority ?? 1,
        // This machine's own settings (defaults, LIVE checks, storage), edited
        // from the web through commands.
        local: report?.local ?? null,
        version: report?.version ?? null,
        tunnels: online ? report?.tunnels ?? [] : [],
        mediaSocket: report?.mediaSocket ?? null,
        jobs: online ? (report?.jobs ?? []).filter((j) => !isVideo(j.quality)).length : 0,
        videoJobs: online ? (report?.jobs ?? []).filter((j) => isVideo(j.quality)).length : 0,
        recording: online ? (report?.jobs ?? []).map((j) => j.name) : [],
        plans: owned.get(n.id) ?? 0,
        lastSeen: report?.at ?? n.last_seen ?? null,
        checkBlocked: this.checkBlocked(n.id),
      };
    });
  }

  checkBlocked(id) {
    const report = this.report(id);
    return (report?.checkErrors ?? 0) >= 3 && Date.now() - (report?.checkErrorAt ?? 0) < timing.checkBlock;
  }

  // Machines that can take a recording now. by = "plans" when creating a plan,
  // "jobs" for an immediate recording. A recording with a picture goes to the
  // smallest video_priority first. Ties: lower load, more free slots, then the primary.
  choose({ quality } = {}, { by = "jobs", exclude = [] } = {}) {
    const video = isVideo(quality);
    const cap = (n) => (video ? n.maxVideo : n.maxJobs);
    const used = (n) => (by === "plans" ? n.plans : video ? n.videoJobs : n.jobs);
    const free = (n) => cap(n) - (video ? n.videoJobs : n.jobs);
    const candidates = this.load().filter((n) => n.online && !exclude.includes(n.id) && fits(n, quality));
    candidates.sort((a, b) =>
      (video ? a.videoPriority - b.videoPriority : 0) ||
      used(a) / cap(a) - used(b) / cap(b) ||
      free(b) - free(a) ||
      (b.role === "primary") - (a.role === "primary"));
    return candidates[0]?.id ?? null;
  }

  // Merged LIVE answers of all machines, newest per channel.
  lives() {
    const merged = {};
    for (const n of this.members()) {
      const report = this.report(n.id);
      if (!report) continue;
      for (const [name, value] of Object.entries(report.lives ?? {}))
        if (!merged[name] || merged[name].checkedAt < value.checkedAt) merged[name] = { ...value, node: n.id };
    }
    return merged;
  }

  recordingAnywhere() {
    const names = new Set();
    for (const n of this.load()) for (const name of n.recording) names.add(name);
    return names;
  }

  send(id, command) {
    // A recording stopped by hand stays stopped, even when its machine goes
    // quiet before it reports the stop.
    if (command.type === "stop" && command.name) this.stopped.set(id + "/" + command.name, Date.now());
    if (id === this.self.id) return this.local.command(command);
    const queue = this.commands.get(id) ?? [];
    queue.push({ id: randomUUID(), ...command, expires: Date.now() + timing.command });
    this.commands.set(id, queue);
    return { queued: true };
  }

  take(id) {
    const queue = (this.commands.get(id) ?? []).filter((c) => c.expires > Date.now());
    this.commands.delete(id);
    return queue;
  }

  // The primary's own edits (web, failover) and those from secondaries.
  apply(op, from) {
    const result = applyOp(this.db, op, {
      authority: true, self: this.self.id, from, remote: from !== this.self.id,
      log: (type, data) => systemEvent(type, data),
      choose: (plan) => this.choose(plan, { by: "plans" }) ?? from,
    });
    if (op.entity === "plan" && !result.rejected) this.local.reload();
    return result;
  }

  transfer(name, from, to, reason) {
    const result = this.apply({ entity: "plan", key: name, op: "transfer", payload: { from, to } }, this.self.id);
    if (!result.rejected) systemEvent("planMoved", { channel: name, from, to, reason });
    return result;
  }

  // The owner found a LIVE but has no free slot: move the plan to the least
  // loaded machine, which records at once using the fresh answer.
  handoff(name, from, check) {
    const plan = listPlans(this.db).find((p) => p.name === name);
    if (!plan || plan.owner !== from) return { to: null, error: "Lịch đã chuyển sang máy khác." };
    const to = this.choose(plan, { exclude: [from] });
    if (!to) {
      systemEvent("noCapacity", { channel: name, from });
      return { to: null };
    }
    this.transfer(name, from, to, "full");
    this.send(to, { type: "recordPlan", name, check });
    return { to };
  }

  // Runs every few seconds on the primary: move plans off machines offline for
  // too long, and back to their home once it is online with room.
  rebalance() {
    this.takeover();
    const now = Date.now();
    const members = this.members();
    const load = new Map(this.load().map((n) => [n.id, n]));
    for (const n of members) {
      if (this.online(n.id)) continue;
      if (!this.offlineSince.has(n.id)) this.offlineSince.set(n.id, Math.max(this.reports.get(n.id)?.at ?? 0, this.started ??= now));
    }
    for (const plan of listPlans(this.db)) {
      const owner = load.get(plan.owner);
      const away = !owner || (!owner.online && now - (this.offlineSince.get(plan.owner) ?? now) >= timing.failover);
      if (away) {
        const to = this.choose(plan, { by: "plans", exclude: [plan.owner] });
        if (to) this.transfer(plan.name, plan.owner, to, "offline");
        else if (!this.warned?.has(plan.name)) {
          (this.warned ??= new Set()).add(plan.name);
          systemEvent("noCapacity", { channel: plan.name, from: plan.owner });
        }
        continue;
      }
      this.warned?.delete(plan.name);
      if (plan.home === plan.owner || !owner?.online) continue;
      const home = load.get(plan.home);
      // A plan being recorded goes home after that recording ends.
      if (home?.online && fits(home, plan.quality) && !owner.recording.includes(plan.name))
        this.transfer(plan.name, plan.owner, plan.home, "home");
    }
  }

  // A machine that went quiet (power cut, network down) while recording: after
  // timing.takeover without a status, each of its recordings starts on another
  // machine with the same settings, video and pictures included. A recording
  // of an auto plan moves the plan along, so the new machine owns it. Without
  // a video slot anywhere, the channel is recorded as data only.
  takeover() {
    const now = Date.now();
    const busy = this.recordingAnywhere();
    for (const n of this.members()) {
      if (n.id === this.self.id) continue;
      const report = this.reports.get(n.id);
      if (!report || now - report.at < timing.takeover) continue;
      for (const job of report.jobs ?? []) {
        const name = String(job.name ?? "").toLowerCase();
        const key = n.id + "/" + name + "/" + (job.started ?? job.id);
        if (!name || this.taken.has(key)) continue;
        // Stopped by hand after its last report, or already recorded elsewhere.
        if ((this.stopped.get(n.id + "/" + name) ?? -Infinity) >= report.at || busy.has(name)) {
          this.taken.set(key, null);
          this.waiting.delete(key);
          continue;
        }
        const to = this.takeOver(n, name, job, now);
        if (to) {
          this.taken.set(key, to);
          this.waiting.delete(key);
          busy.add(name);
        } else if (!this.waiting.has(key)) {
          this.waiting.set(key, { name, from: n.id, fromName: n.name, at: now, quality: job.quality });
          systemEvent("noCapacity", { channel: name, from: n.id, takeover: true });
        }
      }
    }
    this.giveBack();
  }

  takeOver(from, name, job, now) {
    let quality = job.quality ?? "none";
    let to = this.choose({ quality }, { exclude: [from.id] });
    // Data and comments are better than nothing.
    if (!to && isVideo(quality) && (to = this.choose({ quality: "none" }, { exclude: [from.id] }))) quality = "none";
    if (!to) return null;
    const takeover = {
      from: from.id, fromName: from.name, at: now, started: job.started ?? null,
      ...(quality !== job.quality ? { quality: job.quality } : {}),
    };
    const plan = listPlans(this.db).find((p) => p.name === name && p.owner === from.id);
    if (plan) {
      this.transfer(name, from.id, to, "takeover");
      this.send(to, { type: "recordPlan", name, check: { live: true, checkedAt: now }, takeover, quality });
    } else {
      this.send(to, {
        type: "start",
        config: {
          name: job.channel ?? name, mode: "now", quality, takeover,
          interval: job.interval ?? 30, adaptive: !!job.adaptive && quality === job.quality,
          ...(job.previewMinutes != null ? { previewMinutes: job.previewMinutes } : {}),
        },
      });
    }
    systemEvent("takeover", { channel: name, from: from.id, to, quality, wanted: job.quality });
    console.log(`${from.name} mất kết nối, ghi thay @${name} trên ${this.members().find((n) => n.id === to)?.name ?? to}`);
    return to;
  }

  // The first machine is back and still records the same session (only its
  // link was down): its recording is complete, so the stand-in stops and the
  // plan, if any, goes back. Back after a power cut, it records nothing, and
  // the stand-in carries on until the LIVE ends.
  giveBack() {
    for (const n of this.members()) {
      if (!this.online(n.id)) continue;
      for (const job of this.report(n.id)?.jobs ?? []) {
        const t = job.takeover;
        const key = n.id + "/" + job.id;
        if (!t?.from || t.started == null || this.returned.has(key) || !this.online(t.from)) continue;
        const original = (this.report(t.from)?.jobs ?? []).find((j) => j.name === job.name && j.started === t.started);
        if (!original) continue;
        this.returned.add(key);
        const plan = listPlans(this.db).find((p) => p.name === job.name);
        if (plan?.owner === n.id) this.transfer(job.name, n.id, t.from, "back");
        this.send(n.id, { type: "stop", name: job.name });
        systemEvent("takeoverEnd", { channel: job.name, from: n.id, to: t.from, reason: "stillRecording" });
      }
    }
  }

  // For the web: which machine records in place of which, and what still waits for room.
  takeovers() {
    const names = new Map(this.members().map((n) => [n.id, n.name]));
    const list = [];
    for (const n of this.load()) {
      if (!n.online) continue;
      for (const job of this.report(n.id)?.jobs ?? []) {
        const t = job.takeover;
        if (!t?.from) continue;
        list.push({
          name: job.name, id: job.id, node: n.id, nodeName: n.name, from: t.from,
          fromName: names.get(t.from) ?? t.fromName ?? null, at: t.at, quality: job.quality,
          wanted: t.quality ?? job.quality, back: this.online(t.from),
        });
      }
    }
    for (const w of this.waiting.values())
      list.push({ name: w.name, node: null, nodeName: null, from: w.from, fromName: names.get(w.from) ?? w.fromName,
        at: w.at, quality: null, wanted: w.quality, waiting: true });
    return list;
  }

  // Saved channels are split evenly over online machines that are not being
  // rate limited. Recent answers and channels being recorded are skipped.
  splitChecks(names, recent) {
    const lives = this.lives();
    const busy = this.recordingAnywhere();
    const now = Date.now();
    const due = names.filter((name) => !busy.has(name) && !(now - (lives[name]?.checkedAt ?? -Infinity) < recent));
    const workers = this.load().filter((n) => n.online && !n.checkBlocked);
    if (!workers.length) workers.push(...this.load().filter((n) => n.id === this.self.id));
    const shares = new Map(workers.map((n) => [n.id, []]));
    due.forEach((name, i) => shares.get(workers[i % workers.length].id).push(name));
    for (const [id, list] of shares) if (list.length) this.send(id, { type: "checkSaved", names: list });
    return Object.fromEntries([...shares].map(([id, list]) => [id, list.length]));
  }
}

async function readJson(req, limit = 16 << 20) {
  let body = "";
  req.setEncoding("utf8");
  for await (const chunk of req) {
    body += chunk;
    if (body.length > limit) throw Object.assign(Error("Yêu cầu quá lớn."), { status: 413 });
  }
  return body ? JSON.parse(body) : {};
}

// Primary only: answers secondaries that reach 127.0.0.1 through an SSH tunnel.
// Listens on 127.0.0.1:port (port 0 or null: no TCP) and, when socket is
// given, on that Unix socket (mode 0600) for tunnels that forward sockets.
export function startSyncServer({ db, hub, ingester, port, host = "127.0.0.1", socket }) {
  const self = hub.self;
  const handler = async (req, res) => {
    const send = (status, body) => {
      if (res.headersSent) return res.destroy();
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(body));
    };
    try {
      if (req.headers["x-sync-protocol"] !== PROTOCOL)
        return send(426, { error: "Hai máy chạy phiên bản đồng bộ khác nhau. Hãy cập nhật LiveRecorder trên cả hai máy." });
      const token = /^Bearer (\S{20,200})$/.exec(req.headers.authorization ?? "")?.[1];
      let peer = token && db.get("SELECT * FROM nodes WHERE token_hash = ? AND revoked_at IS NULL", hashToken(token));
      if (!peer || peer.id === self.id) return send(401, { error: "Token không hợp lệ hoặc đã bị thu hồi." });
      const url = new URL(req.url, "http://sync");
      const path = url.pathname;
      if (path === "/sync/hello" && req.method === "POST") {
        const body = await readJson(req);
        const id = String(body.node_id ?? "");
        if (!nodePattern.test(id)) return send(400, { error: "Thiếu mã máy." });
        if (peer.id !== id) {
          if (!peer.id.startsWith("pending-")) return send(409, { error: "Token này thuộc máy khác." });
          // First hello: the invitation takes the machine's own ID, so its
          // existing recordings keep their node_id.
          db.transaction(() => {
            const existing = db.get("SELECT * FROM nodes WHERE id = ?", id);
            if (existing?.role === "primary") throw Object.assign(Error("Mã máy trùng máy chính."), { status: 409 });
            db.run("DELETE FROM nodes WHERE id = ?", peer.id);
            db.run(`INSERT INTO nodes (id, name, role, token_hash, max_jobs, max_video, rev) VALUES (?, ?, 'secondary', ?, ?, ?, ?)
              ON CONFLICT (id) DO UPDATE SET token_hash = excluded.token_hash, revoked_at = NULL, name = excluded.name, rev = excluded.rev`,
            id, peer.name, peer.token_hash, peer.max_jobs, peer.max_video, bumpRev(db));
          });
          systemEvent("nodeJoined", { node: id, name: peer.name });
        }
        db.run("UPDATE nodes SET last_seen = ? WHERE id = ?", Date.now(), id);
        return send(200, { rev: currentRev(db), now: Date.now(), primary: { id: self.id, name: self.name } });
      }
      if (peer.id.startsWith("pending-")) return send(409, { error: "Máy chưa chào máy chính." });
      if (path === "/sync/poll" && req.method === "GET") {
        const since = Number(url.searchParams.get("since") ?? 0);
        const wait = Math.min(Number(url.searchParams.get("wait") ?? 0), 60000);
        if (!Number.isSafeInteger(since) || since < 0 || !(wait >= 0)) return send(400, {});
        const end = Date.now() + wait;
        // Web edits on the primary come from another process, so check the rev
        // instead of waiting for a signal.
        while (Date.now() < end && currentRev(db) <= since && !hub.commands.get(peer.id)?.length && !req.destroyed)
          await sleep(Math.min(250, end - Date.now()));
        if (req.destroyed) return;
        return send(200, { ...changesSince(db, since), commands: hub.take(peer.id) });
      }
      if (path === "/sync/ops" && req.method === "POST") {
        const { ops } = await readJson(req);
        if (!Array.isArray(ops) || ops.length > 500) return send(400, {});
        const results = [];
        for (const op of ops) {
          const opId = String(op?.op_id ?? "");
          if (!opId) continue;
          const done = db.get("SELECT result FROM applied_ops WHERE op_id = ?", opId);
          if (done) {
            results.push({ op_id: opId, ...JSON.parse(done.result) });
            continue;
          }
          let result;
          try {
            result = op.entity === "recording" ? await removeRecording(peer.id, op) : hub.apply(op, peer.id);
          } catch (error) {
            result = { rejected: error.message };
          }
          // Keep only what the sender needs to settle its copy.
          const stored = { rejected: result.rejected, rows: result.rows ?? [] };
          db.run("INSERT INTO applied_ops (op_id, result, at) VALUES (?, ?, ?)", opId, JSON.stringify(stored), Date.now());
          if (result.rejected) systemEvent("opRejected", { node: peer.id, entity: op.entity, key: op.key, reason: result.rejected });
          results.push({ op_id: opId, ...stored });
        }
        return send(200, { results, rev: currentRev(db) });
      }
      if (path === "/sync/status" && req.method === "POST") {
        const body = await readJson(req);
        hub.setReport(peer.id, {
          jobs: Array.isArray(body.jobs) ? body.jobs : [],
          plans: Array.isArray(body.plans) ? body.plans : [],
          lives: body.lives && typeof body.lives === "object" ? body.lives : {},
          checkErrors: Number(body.checkErrors) || 0,
          checkErrorAt: Number(body.checkErrorAt) || 0,
          pending: Number(body.pending) || 0,
          version: body.version,
          local: body.local && typeof body.local === "object" ? body.local : null,
          tunnels: Array.isArray(body.tunnels) ? body.tunnels.slice(0, 8) : [],
          mediaSocket: typeof body.mediaSocket === "string" && /^\/[^\s:]+\.sock$/.test(body.mediaSocket) ? body.mediaSocket : null,
          // Stopped on purpose: its recordings end with it, nothing to take over.
          leaving: !!body.leaving,
        });
        db.run("UPDATE nodes SET last_seen = ? WHERE id = ?", Date.now(), peer.id);
        return send(200, { lives: hub.lives(), nodes: hub.load(), takeovers: hub.takeovers(), now: Date.now() });
      }
      if (path === "/sync/handoff" && req.method === "POST") {
        const { name, check } = await readJson(req);
        return send(200, hub.handoff(String(name).toLowerCase(), peer.id, check));
      }
      if (path === "/sync/start" && req.method === "POST") {
        const { config, node } = await readJson(req);
        const to = node || hub.choose(config) || peer.id;
        if (to !== peer.id) hub.send(to, { type: "start", config });
        return send(200, { node: to });
      }
      if (path === "/sync/command" && req.method === "POST") {
        const { node: to, command } = await readJson(req);
        if (!remoteCommands.includes(command?.type) || !hub.members().some((n) => n.id === to))
          return send(400, { error: "Lệnh không hợp lệ." });
        if (!hub.online(to)) return send(409, { error: "Máy đó đang ngoại tuyến." });
        return send(200, hub.send(to, command) ?? {});
      }
      if (path === "/sync/check" && req.method === "POST") {
        const { names } = await readJson(req);
        return send(200, hub.local.checkSaved(Array.isArray(names) ? names : undefined) ?? {});
      }
      if (path === "/sync/events" && req.method === "POST") {
        const body = await readJson(req);
        const folder = body.folder;
        const system = body.file === "system";
        if (!system && !folderPattern.test(folder ?? "")) return send(400, { error: "Tên phiên không hợp lệ." });
        const dir = system ? archiveDir(peer.id) : archiveDir(peer.id, folder);
        const file = join(dir, system ? "system-events.jsonl" : "events.jsonl");
        if (!system && existsSync(file + ".zst")) return send(200, { size: Number(body.from) + Buffer.byteLength(body.text ?? ""), closed: true });
        await mkdir(dir, { recursive: true, mode: 0o700 });
        const size = (await stat(file).catch(() => null))?.size ?? 0;
        const text = typeof body.text === "string" ? body.text : "";
        if (Number(body.from) !== size) return send(200, { size });
        if (text && !text.endsWith("\n")) return send(400, { error: "Đoạn gửi phải kết thúc bằng dòng hoàn chỉnh." });
        if (text) await appendFile(file, text, { mode: 0o600 });
        const after = size + Buffer.byteLength(text);
        if (system) ingester?.system(peer.id, file);
        else if (ingester) {
          await ingester.add(dir, { nodeId: peer.id, disk: "archive", close: !!body.close });
          // A finished session is kept packed, as on the recorder.
          if (body.close) await compressFile(file).catch(() => {});
        }
        return send(200, { size: after });
      }
      const fileMatch = path.match(/^\/sync\/files\/([^/]+)\/([^/]+)$/);
      if (fileMatch && req.method === "PUT") {
        const [, folder, name] = fileMatch.map(decodeURIComponent);
        if (!folderPattern.test(folder) || !Object.hasOwn(sessionFiles, name)) return send(400, { error: "Tệp không hợp lệ." });
        const target = join(archiveDir(peer.id, folder), sessionFiles[name]);
        await mkdir(join(target, ".."), { recursive: true, mode: 0o700 });
        const temp = target + "." + randomUUID() + ".partial";
        try {
          await pipeline(req, createWriteStream(temp, { mode: 0o600 }));
          await rename(temp, target);
        } finally {
          await rm(temp, { force: true });
        }
        // A newer summary (analysis redone) refreshes the stored copy.
        if (name === "summary.json" && ingester)
          await ingester.add(archiveDir(peer.id, folder), { nodeId: peer.id, disk: "archive", close: true });
        return send(200, {});
      }
      const blob = path.match(/^\/sync\/blobs\/([0-9a-f]{64})$/);
      if (blob) {
        const file = blobPath(blob[1]);
        if (req.method === "GET") {
          if (!existsSync(file)) return send(404, {});
          res.writeHead(200, { "Content-Type": "application/octet-stream" });
          return createReadStream(file).pipe(res);
        }
        if (req.method === "PUT") {
          if (existsSync(file)) {
            req.resume();
            return send(200, {});
          }
          await saveBlob(req, blob[1]);
          return send(200, {});
        }
      }
      return send(404, { error: "Không có điểm cuối này." });
    } catch (error) {
      send(error.status ?? 500, { error: error.message });
    }
  };
  const server = createServer(handler);

  // Deleting on a secondary deletes the copy here as well.
  async function removeRecording(nodeId, op) {
    const folder = String(op.key);
    if (op.op !== "delete" || !folderPattern.test(folder)) return { rejected: "Thao tác không hợp lệ." };
    if (ingester) deleteRecording(ingester.db, nodeId, folder);
    await rm(archiveDir(nodeId, folder), { recursive: true, force: true });
    systemEvent("recordingDeleted", { node: nodeId, folder });
    return { rows: [] };
  }

  if (port) server.listen(port, host);
  if (socket) {
    server.unix = createServer(handler);
    server.unixReady = listenSocket(server.unix, socket).then(
      () => console.log("Máy chính: socket đồng bộ " + socket),
      (error) => console.error("Không mở được socket đồng bộ " + socket + ":", error.message));
  }
  return server;
}

// A blob is stored under its SHA-256; a wrong hash is discarded.
export async function saveBlob(stream, sha) {
  await mkdir(dataPath("blobs"), { recursive: true, mode: 0o700 });
  const target = blobPath(sha);
  const temp = target + "." + randomUUID() + ".partial";
  const hash = createHash("sha256");
  try {
    await pipeline(stream, async function* (source) {
      for await (const chunk of source) {
        hash.update(chunk);
        yield chunk;
      }
    }, createWriteStream(temp, { mode: 0o600 }));
    if (hash.digest("hex") !== sha) throw Error("Mã băm không khớp.");
    await rename(temp, target);
  } finally {
    await rm(temp, { force: true });
  }
}
