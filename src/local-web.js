import { account, avatarFile } from "./accounts.js";
import { connectionInfo, lives, continuous, playlist } from "./cuts.js";
import { createInterface } from "node:readline";
import { imageUrl, interaction } from "./participants.js";
import { recordingRoot, configure, storage, indexSessions, archiveSessions, recordingBytes, local } from "./storage.js";
import { base, socketPath } from "./paths.js";
import { serveAsset } from "./assets.js";
import { listenSocket } from "./media-gateway.js";
import { createHash } from "node:crypto";
import { localNode } from "./node.js";
import { deleteRecording, ingest, ingestSystem, liveTotals, openEvents, systemEvents } from "./db/events.js";
import { change, queue, stateDb } from "./shared-state.js";
import { mediaTokens, nodes as listNodes } from "./db/state.js";
import { systemFile } from "./system-events.js";
import { searchComments, viewerHistory } from "./db/search.js";
import { createServer } from "node:http";
import { readRecordingSettings, saveRecordingSettings } from "./recording-settings.js";
import { readChannelNotes, saveChannelNote } from "./channel-notes.js";
import { readChecks, saveChecks } from "./live-checks.js";
import { readPinnedChannels, readSavedChannels, updatePinnedChannels, updateSavedChannels } from "./saved-channels.js";
import { requestManager, offlineMessage, recordMode } from "./manager.js";
import { createReadStream, existsSync } from "node:fs";
import { readdir, readFile, mkdir, stat, open, rm } from "node:fs/promises";
import { join, resolve } from "node:path";

import { parsePreviewMinutes, previewFrames } from "./previews.js";
import { parseQuality, parseInterval, prepare } from "./media.js";
import { findMusic, musicData, parseStart } from "./music.js";
import { statsAverage } from "./analysis.js";
import { RAW, interactionsFile, readHead, readInteractions, readPlainOrPacked } from "./interactions.js";
import { channelStats, marketStats } from "./channel-stats.js";
const scanning = new Set();
const preparing = new Set();
const failed = new Set();
await mkdir(local, { recursive: true, mode: 0o700 });
const host = "127.0.0.1:" + (process.env.PORT || 7450);
const apiMode = process.argv.includes("--api") || process.env.LIVE_RECORDER_WEB_MODE === "api";
process.chdir(base);
const cache = new Map();
// Opened on first use; the recorder keeps it up to date.
let events;
let caughtUp = 0;
let catching = null;
// The recorder copies journals every 10 seconds. This covers sessions recorded
// while it was off, before searching across every channel.
function catchUp() {
  events ??= openEvents();
  if (catching || Date.now() - caughtUp < 10000) return catching;
  caughtUp = Date.now();
  catching = (async () => {
    const nodeId = localNode().id;
    for (const { dir, disk } of indexSessions().values())
      await ingest(events, { nodeId, dir, disk }).catch(() => null);
  })().finally(() => (catching = null));
  return catching;
}
const running = await requestManager("list");
const existing = [...(running.plans ?? []), ...running.jobs];
if (existing.length) {
  saveRecordingSettings({
    channels: Object.fromEntries(existing.map(config => [config.name, config])),
  }, true);
}
// The primary also lists what other machines recorded (journal, summary and
// images, no video). A folder on a local disk wins over its archived copy.
function sessionIndex() {
  const local = indexSessions();
  if (localNode().role !== "primary") return local;
  const merged = archiveSessions();
  for (const [id, entry] of local) merged.set(id, entry);
  return merged;
}
const stateNodes = () => listNodes(stateDb());
const nodeNames = () => {
  try {
    return new Map(stateNodes().map((n) => [n.id, n.name]));
  } catch {
    return new Map();
  }
};
async function readText(file) {
  const stream = readPlainOrPacked(file);
  if (!stream) return "";
  let text = "";
  for await (const chunk of stream) text += chunk;
  return text;
}
// An archived session is described from events.sqlite, which the primary
// filled when the journal arrived.
async function describeArchive(id, { dir, node: owner }) {
  events ??= openEvents();
  const rec = events.get("SELECT * FROM recordings WHERE node_id = ? AND folder = ?", owner, id);
  // Described again only when the copy changed: new journal lines, the end,
  // new pictures or summary. The page asks every few seconds.
  const key = [
    dir,
    rec?.id,
    rec?.ingested_lines,
    rec?.closed,
    rec?.summary?.length,
    (await stat(dir).catch(() => null))?.mtimeMs,
    (await stat(join(dir, "media")).catch(() => null))?.mtimeMs,
    (await stat(join(dir, "summary.json")).catch(() => null))?.mtimeMs,
  ].join("/");
  const cached = cache.get(id);
  if (cached?.key === key && Date.now() < cached.expires) return cached.item;
  const summary = rec?.summary ? JSON.parse(rec.summary)
    : await readFile(join(dir, "summary.json"), "utf8").then(JSON.parse).catch(() => null);
  const entries = await readdir(join(dir, "media")).catch(() => []);
  const head = await readHead(join(dir, "events.jsonl")).catch(() => "");
  const connected = head.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .find((r) => r?.type === "connected");
  const last = rec ? events.get("SELECT viewers, hearts FROM samples WHERE recording_id = ? ORDER BY line DESC LIMIT 1", rec.id) : null;
  const item = {
    quality: rec?.quality ?? "none",
    playMs: 0,
    roomId: rec?.room_id ?? null,
    displayName: connected?.displayName,
    video: false,
    id,
    disk: "archive",
    node: owner,
    nodeName: nodeNames().get(owner) ?? owner.slice(0, 8),
    size: 0,
    ms: rec?.max_ms ?? 0,
    started: rec?.started ?? undefined,
    avatar: entries.includes("avatar.jpg") ? "/media/" + id + "/avatar.jpg" : undefined,
    thumb: entries.includes("thumbnail.jpg") ? "thumbnail.jpg" : undefined,
    viewers: rec?.closed ? summary?.peakViewers : last?.viewers,
    hearts: rec?.closed ? summary?.lastTotalHearts : last?.hearts,
    ...(rec?.closed ? await viewerStats(dir, summary) : {}),
    // Still being recorded elsewhere until the other machine sends the end.
    status: !rec?.closed ? "remote" : summary ? "saved" : "partial",
  };
  item.totalSize = await recordingBytes(dir);
  cache.set(id, { key, item, expires: Date.now() + 60000 });
  return item;
}

// Earlier journals stored avatar URLs only in the detailed interaction archive.
async function restoreAvatars(dir, rows) {
  const bySequence = new Map();
  for (const row of rows) {
    if (row.sequence) bySequence.set(row.sequence, row);
  }
  if (!bySequence.size) return;
  const input = readInteractions(dir);
  if (!input) return;
  const lines = createInterface({ input, crlfDelay: Infinity });
  for await (const line of lines) {
    try {
      const { sequence, type, data } = JSON.parse(line);
      const row = bySequence.get(sequence);
      if (row?.type !== type || !row) continue;
      const url = interaction(type, data).profile?.avatarUrl;
      if (url) (row.profile ??= {}).avatarUrl = url;
    } catch {
      // Ignore incomplete records in the optional archive.
    }
  }
}

// Older sessions may contain a profile for the host among the participants.
async function archivedOwner(dir, id) {
  const user = id.split("-")[0].toLowerCase();
  const people = JSON.parse(await readFile(join(dir, "participants.json"), "utf8"));
  const owner = people.find((p) => p.username?.toLowerCase() === user);
  return {
    avatar: imageUrl(owner?.profile?.avatarUrl),
    displayName: owner?.nickname?.trim(),
  };
}

// Older summaries predate the average. Derive it from stats.csv once per cache entry.
async function viewerStats(dir, summary) {
  if (summary && "averageViewers" in summary)
    return { averageViewers: summary.averageViewers, viewerMs: summary.viewerMs ?? 0 };
  const csv = await readFile(join(dir, "stats.csv"), "utf8").catch(() => "");
  return csv ? statsAverage(csv) : { averageViewers: null, viewerMs: 0 };
}

// Comments and coins per live for the session rail, read from events.sqlite.
// A live is counted again only after one of its recordings stored more lines.
const totalsCache = new Map();
function attachTotals(grouped, index) {
  events ??= openEvents();
  const nodeId = localNode().id;
  const seen = new Set();
  for (const live of grouped) {
    seen.add(live.id);
    const recs = live.sources
      .map((s) => events.get("SELECT id, ingested_lines FROM recordings WHERE node_id = ? AND folder = ?",
        index.get(s.id)?.node ?? nodeId, s.id))
      .filter(Boolean);
    if (!recs.length) continue;
    const key = recs.map((r) => r.id + ":" + r.ingested_lines).join("/");
    let cached = totalsCache.get(live.id);
    if (cached?.key !== key) {
      try {
        cached = { key, totals: liveTotals(events, recs.map((r) => r.id)) };
      } catch {
        continue;
      }
      totalsCache.set(live.id, cached);
    }
    Object.assign(live, cached.totals);
  }
  for (const id of totalsCache.keys()) if (!seen.has(id)) totalsCache.delete(id);
}

async function describe(id, entry, jobs, interrupted) {
  if (entry.disk === "archive") return describeArchive(id, entry);
  const { dir, disk } = entry;
  const job = jobs.get(id);
  const info = await stat(join(dir, "events.jsonl")).catch(() => null);
  const size =
    (await stat(join(dir, "video.mkv")).catch(() => null))?.size ??
    (await stat(join(dir, "audio.m4a")).catch(() => null))?.size ??
    0;
  const key = [
    dir,
    info?.mtimeMs,
    (await stat(dir).catch(() => null))?.mtimeMs,
    (await stat(join(dir, "media")).catch(() => null))?.mtimeMs,
    (await stat(join(dir, "media", "play.m3u8")).catch(() => null))?.mtimeMs,
    size,
    job?.stopping,
    !!job,
    interrupted.has(id),
  ].join("/");
  const cached = cache.get(id);
  // In-place edits to sidecar files do not change directory timestamps.
  if (!job && !preparing.has(id) && cached?.key === key && Date.now() < cached.expires)
    return cached.item;
  let last = {};
  if (info?.size) {
    const handle = await open(join(dir, "events.jsonl"), "r");
    try {
      const buffer = Buffer.alloc(Math.min(16384, info.size));
      await handle.read(buffer, 0, buffer.length, info.size - buffer.length);
      const lines = buffer.toString().split("\n");
      last = JSON.parse(lines.at(-2) || "{}");
    } catch {
    } finally {
      await handle.close();
    }
  }
  const entries = await readdir(join(dir, "media")).catch(() => []);
  const frames = entries
    .filter((f) => /^frame-\d+\.jpg$/.test(f))
    .sort();
  const summary = job
    ? null
    : await readFile(join(dir, "summary.json"), "utf8")
        .then(JSON.parse)
        .catch(() => null);
  const quality = job?.quality ?? last.quality ?? "best";
  const recorded = quality === "none" ? last.connected : size;
  const room = await connectionInfo(dir).catch(() => ({ roomId: null }));
  const hasAvatar = entries.includes("avatar.jpg");
  const archived = !job && summary && (!hasAvatar || !room.displayName)
    ? await archivedOwner(dir, id).catch(() => null)
    : null;
  const item = {
    quality,
    playMs: (await playlist(dir, id)).ms,
    roomId: room.roomId,
    displayName: room.displayName || archived?.displayName,
    video: existsSync(join(dir, "video.mkv")),
    id,
    disk,
    size,
    ms: last.ms ?? 0,
    started: info?.birthtimeMs,
    avatar: hasAvatar ? "/media/" + id + "/avatar.jpg" : archived?.avatar,
    thumb: previewFrames(entries).at(-1)?.file ?? (job ? frames.at(-1) : frames[0]) ??
      (entries.includes("thumbnail.jpg") ? "thumbnail.jpg" : undefined),
    viewers: job ? last.viewers : summary?.peakViewers,
    hearts: job ? last.hearts : summary?.lastTotalHearts,
    ...(job ? {} : await viewerStats(dir, summary)),
    status: job
      ? job.stopping
        ? "saving"
        : recorded
          ? "live"
          : "connecting"
      : !recorded
        ? "failed"
        : interrupted.has(id) ||
            !summary ||
            last.reason === "disconnected" ||
            /^ffmpeg exit [1-9]/.test(last.reason)
          ? "partial"
          : "saved",
  };
  if (!job && !preparing.has(id)) cache.set(id, { key, item, expires: Date.now() + 60000 });
  return item;
}
// Every session described for /sessions and /live.m3u8. Pages ask every
// 4 seconds, from several browsers: requests that arrive while a pass runs get
// that pass's answer instead of starting another one beside it. A few
// sessions at a time keep the files open and the memory in use small.
let describing = null;
function describeAll(index, ids, jobs, interrupted) {
  describing ??= (async () => {
    const sessions = new Array(ids.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(16, ids.length) }, async () => {
      while (next < ids.length) {
        const i = next++;
        const entry = index.get(ids[i]);
        const item = await describe(ids[i], entry, jobs, interrupted);
        item.totalSize ??= await recordingBytes(entry.dir);
        sessions[i] = item;
      }
    }));
    // Deleted or moved sessions leave the cache.
    for (const id of cache.keys()) if (!index.has(id)) cache.delete(id);
    return sessions;
  })().finally(() => (describing = null));
  return describing;
}

// A session's journal as the JSON of an array of rows. A LIVE that is
// open on a page is asked again every few seconds: one read per session at a
// time, shared by the requests that arrive meanwhile.
const reading = new Map();
function journalRows(id, dir, available) {
  let run = reading.get(id);
  if (!run) {
    run = (async () => {
      if (!available.includes("events.jsonl")) return Buffer.from("[]");
      const raw = await readText(join(dir, "events.jsonl"));
      const lines = raw.split("\n").slice(0, -1);
      // Each line is checked, as before, but not kept as an object.
      let avatars = false;
      for (const line of lines) if (JSON.parse(line)?.profile?.avatarUrl) avatars = true;
      // Earlier journals kept avatars only in interactions.jsonl.
      if (!avatars && available.includes(RAW)) {
        const rows = lines.map((line) => JSON.parse(line));
        await restoreAvatars(dir, rows).catch(() => {});
        return Buffer.from(JSON.stringify(rows));
      }
      return Buffer.from("[" + lines.join(",") + "]");
    })().finally(() => reading.delete(id));
    reading.set(id, run);
  }
  return run;
}

const files = [
  "audio.m4a",
  "video.mkv",
  "music.json",
  "minutes.csv",
  "stats.csv",
  "events.jsonl",
  "participants.json",
  "participants-supplement.json",
  "interactions.jsonl",
  "summary.json",
];
const handler = async (req, res) => {
  // parts: an answer already written as JSON, in pieces that may be shared
  // with other requests (the journal of /data), sent without joining them.
  const send = (obj, status = 200, parts = [Buffer.from(JSON.stringify(obj))]) => {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    // The web on the Mac keeps the last answer and asks again with
    // If-None-Match: an unchanged answer costs a 304 over the tunnel.
    if (status === 200 && req.method === "GET") {
      const hash = createHash("sha1");
      for (const part of parts) hash.update(part);
      const etag = '"' + hash.digest("base64url") + '"';
      res.setHeader("ETag", etag);
      if (req.headers["if-none-match"] === etag) {
        res.statusCode = 304;
        return res.end();
      }
    }
    res.statusCode = status;
    res.setHeader("Content-Length", parts.reduce((n, part) => n + part.length, 0));
    for (const part of parts.slice(0, -1)) res.write(part);
    res.end(parts.at(-1));
  };
  // Over a Unix socket (the api on osv, reached through ssh -L) only programs
  // of this user connect: no browser, so no Origin. Over TCP accept any port
  // on a loopback name so SSH tunnels (-L 24750:127.0.0.1:7450) work, while
  // foreign hostnames (DNS rebinding) are still rejected.
  const viaSocket = !req.socket.remotePort;
  const loopback = /^(127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/;
  if (viaSocket ? !!req.headers.origin : (
    !loopback.test(req.headers.host ?? "") ||
    (req.headers.origin &&
      req.headers.origin !== "http://" + req.headers.host))
  )
    return send({}, 403);
  try {
    const url = new URL(req.url, "http://" + host);
    const path = url.pathname;
    if (["/account", "/account/avatar"].includes(path) && req.method === "GET") {
      const user = url.searchParams.get("user");
      if (!/^\w[\w.]{0,63}$/.test(user ?? "")) return send({}, 400);
      if (path === "/account") return send(await account(user));
      const photo = await readFile(avatarFile(user)).catch(() => null);
      if (!photo) return send({}, 404);
      res.writeHead(200, {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, max-age=604800",
      });
      return res.end(photo);
    }
    // Recordings running now, for the "Đang LIVE" table: this machine's with
    // their ids, other machines' by channel name.
    if (path === "/live-now" && req.method === "GET") {
      const now = await requestManager("list");
      const self = now.node ?? {};
      return send({
        jobs: [
          ...(now.jobs ?? []).map((j) => ({ id: j.id, name: j.name.toLowerCase(), quality: j.quality, started: j.started ?? null,
            node: self.id, nodeName: self.name, direct: true })),
          ...(now.remoteJobs ?? []).map((j) => ({ name: j.name, node: j.node, nodeName: j.nodeName, direct: false })),
        ],
      });
    }
    // Following a LIVE recorded here (or copied here, on the primary): new
    // lines of its journal every two seconds, as server-sent events.
    if (path === "/follow" && req.method === "GET") {
      const id = url.searchParams.get("id") ?? "";
      const session = /^[\w.-]+$/.test(id) && ![".", ".."].includes(id) ? sessionIndex().get(id) : null;
      if (!session) return send({}, 404);
      const file = join(session.dir, "events.jsonl");
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
      res.write(`event: source\ndata: ${JSON.stringify({ name: localNode().name, direct: true })}\n\n`);
      let offset = null;
      let closed = false;
      req.on("close", () => (closed = true));
      while (!closed) {
        const size = (await stat(file).catch(() => null))?.size ?? 0;
        const from = offset ?? Math.max(0, size - 64 * 1024);
        if (size > from) {
          const handle = await open(file, "r");
          const buffer = Buffer.alloc(Math.min(size - from, 512 * 1024));
          await handle.read(buffer, 0, buffer.length, from).finally(() => handle.close());
          const text = buffer.toString("utf8");
          const cut = text.lastIndexOf("\n") + 1;
          const lines = text.slice(0, cut).split("\n").filter(Boolean);
          // The first read starts in the middle of a line.
          if (offset === null && from > 0) lines.shift();
          offset = from + Buffer.byteLength(text.slice(0, cut));
          if (lines.length) res.write(`event: lines\ndata: ${JSON.stringify(lines)}\n\n`);
        } else offset ??= from;
        res.write(": ping\n\n");
        await new Promise((r) => setTimeout(r, Number(process.env.LIVE_RECORDER_FOLLOW_MS) || 2000));
      }
      return res.end();
    }
    // The tail of a session's journal from a byte offset, for following a
    // LIVE when the recording machine itself cannot be reached.
    if (path === "/journal" && req.method === "GET") {
      const id = url.searchParams.get("id") ?? "";
      const from = Math.max(0, Math.trunc(Number(url.searchParams.get("from")) || 0));
      if (!/^[\w.-]+$/.test(id) || [".", ".."].includes(id)) return send({}, 400);
      const session = sessionIndex().get(id);
      const file = session && join(session.dir, "events.jsonl");
      if (!file || !existsSync(file)) return send({}, 404);
      const { size } = await stat(file);
      const start = Math.min(from, size);
      const end = Math.min(size, start + 512 * 1024);
      let text = "";
      if (end > start) {
        const handle = await open(file, "r");
        try {
          const buffer = Buffer.alloc(end - start);
          await handle.read(buffer, 0, buffer.length, start);
          text = buffer.toString("utf8");
        } finally {
          await handle.close();
        }
      }
      // Whole lines only: the rest comes next time.
      const cut = text.lastIndexOf("\n") + 1;
      return send({ from: start, to: start + Buffer.byteLength(text.slice(0, cut)), size, text: text.slice(0, cut) });
    }
    const media = path.match(
      /^\/media\/([\w.-]+)\/(avatar\.jpg|thumbnail\.jpg|preview-\d{12}\.jpg|play\.m3u8|play\d+\.ts|frame-\d{6,}\.jpg)$/,
    );
    if (media && ![".", ".."].includes(media[1])) {
      const session = sessionIndex().get(media[1]);
      if (!session) return send({}, 404);
      const file = join(session.dir, "media", media[2]);
      if (!existsSync(file)) return send({}, 404);
      res.setHeader(
        "Content-Type",
        media[2].endsWith("jpg")
          ? "image/jpeg"
          : media[2].endsWith("ts")
            ? "video/mp2t"
            : "application/vnd.apple.mpegurl",
      );
      res.setHeader("Cache-Control", "no-store");
      return createReadStream(file)
        .on("error", () => res.destroy())
        .pipe(res);
    }
    const snapshot =
      req.method === "POST" ||
      ["/sessions", "/data", "/live.m3u8", "/channel-stats", "/market-stats"].includes(path)
        ? await requestManager("list")
        : { jobs: [] };
    const jobs = new Map(snapshot.jobs.map((job) => [job.id, job]));
    const interrupted = new Set(snapshot.interrupted);
    if (
      req.method === "POST" &&
      path === "/prepare" &&
      req.headers["x-recorder"] === "1"
    ) {
      const id = url.searchParams.get("id");
      if (
        !id ||
        !/^[\w.-]+$/.test(id) ||
        [".", ".."].includes(id) ||
        jobs.has(id) ||
        preparing.has(id)
      )
        return send({}, 400);
      const dir = indexSessions().get(id)?.dir;
      if (!dir) return send({}, 404);
      if (!existsSync(join(dir, "video.mkv"))) return send({}, 404);
      let interval;
      try {
        interval = parseInterval(url.searchParams.get("interval") ?? "30");
      } catch (error) {
        return send({ error: error.message }, 400);
      }
      preparing.add(id);
      failed.delete(id);
      prepare(dir, interval)
        .catch(() => failed.add(id))
        .finally(() => {
          cache.delete(id);
          preparing.delete(id);
        });
      return send({});
    }
    if (req.method === "POST") {
      if (req.headers["x-recorder"] !== "1") return send({}, 403);
      if (path === "/recording-settings" || path === "/import-recording-settings") {
        let body = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 1024 * 1024) return send({ error: "Cấu hình quá lớn." }, 413);
        }
        try {
          const data = JSON.parse(body);
          if (path === "/import-recording-settings") return send(saveRecordingSettings(data, true));
          return send(saveRecordingSettings({ defaults: data }));
        } catch (err) {
          return send({ error: err.code ? "Không lưu được cấu hình ghi." : err.message }, 400);
        }
      }
      // Saves a channel's recording options without starting anything.
      if (path === "/channel-settings") {
        let body = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 64 * 1024) return send({ error: "Cấu hình quá lớn." }, 413);
        }
        try {
          const { name, ...config } = JSON.parse(body);
          return send(saveRecordingSettings({ channels: { [String(name ?? "")]: config } }));
        } catch (err) {
          return send({ error: err.code ? "Không lưu được cấu hình ghi." : err.message }, 400);
        }
      }
      if (path === "/pinned-channels") {
        let body = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 64 * 1024) return send({ error: "Danh sách quá lớn." }, 413);
        }
        try {
          return send({ pinnedChannels: updatePinnedChannels(JSON.parse(body)) });
        } catch (err) {
          return send({ error: err.code ? "Không lưu được kênh ghim." : err.message }, 400);
        }
      }
      if (path === "/saved-channels") {
        let body = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 64 * 1024) return send({ error: "Danh sách quá lớn." }, 413);
        }
        try {
          const change = JSON.parse(body);
          const savedChannels = updateSavedChannels(change);
          // New channels get one check now instead of waiting for the next round.
          if (change?.add?.length)
            await requestManager("checkSaved", { names: change.add }).catch(() => {});
          return send({ savedChannels });
        } catch (err) {
          return send({ error: err.code ? "Không lưu được danh sách kênh." : err.message }, 400);
        }
      }
      if (path === "/check-live") {
        const result = await requestManager("checkSaved");
        return send(result, result.error ? 409 : 200);
      }
      if (path === "/channel-notes") {
        let body = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 64 * 1024) return send({ error: "Ghi chú quá lớn." }, 413);
        }
        try {
          const data = JSON.parse(body);
          return send(saveChannelNote(data?.name, data));
        } catch (err) {
          return send({ error: err.code ? "Không lưu được nhãn và ghi chú." : err.message }, 400);
        }
      }
      if (path === "/music") {
        const id = url.searchParams.get("id");
        const start = parseStart(url.searchParams.get("start"));
        if (start === null)
          return send({ error: "Mốc video không hợp lệ" }, 400);
        const dir = indexSessions().get(id)?.dir;
        if (!dir || !existsSync(join(dir, "video.mkv")))
          return send({ error: "Không tìm thấy video" }, 404);
        if (jobs.has(id) || preparing.has(id) || scanning.has(id))
          return send({ error: "Phiên đang ghi hoặc đang xử lý" }, 409);
        scanning.add(id);
        try {
          const track = await findMusic(dir, start);
          try {
            // A secondary sends the new music.json to the primary.
            events ??= openEvents();
            events.run("UPDATE recordings SET files_dirty = 1 WHERE node_id = ? AND folder = ? AND closed = 1", localNode().id, id);
          } catch {}
          return send({ track });
        } catch (error) {
          return send(
            {
              error: error.code
                ? "Không đọc hoặc lưu được dữ liệu nhạc"
                : error.message,
            },
            502,
          );
        } finally {
          scanning.delete(id);
        }
      }
      if (path === "/checks") {
        const data = {
          minutes: Number(url.searchParams.get("minutes")),
          gapSeconds: Number(url.searchParams.get("gapSeconds")),
          jitterSeconds: Number(url.searchParams.get("jitterSeconds") ?? NaN),
        };
        if (snapshot.unavailable) {
          try {
            return send(saveChecks(data));
          } catch (error) {
            return send({ error: error.code ? "Không lưu được lịch kiểm tra" : error.message }, 400);
          }
        }
        const result = await requestManager("checks", data);
        return send(result, result.error ? 400 : 200);
      }
      if (path === "/storage") {
        const disk = url.searchParams.get("disk");
        if (!storage().options.some((o) => o.name === disk && o.online))
          return send({ error: "Không thể dùng ổ này" }, 400);
        try {
          configure(disk, url.searchParams.get("folder"));
          return send({});
        } catch (e) {
          return send({ error: e.message }, 400);
        }
      }
      if (path === "/delete") {
        const id = url.searchParams.get("id");
        const session = indexSessions().get(id);
        if (!session || session.disk !== url.searchParams.get("disk"))
          return send({ error: "Không tìm thấy phiên trên ổ đã chọn" }, 404);
        if (
          jobs.has(id) ||
          scanning.has(id) ||
          preparing.has(id) ||
          !existsSync(join(session.dir, "summary.json")) ||
          !existsSync(join(session.dir, "events.jsonl"))
        )
          return send({ error: "Phiên chưa kết thúc hoặc đang xử lý" }, 409);
        if (req.headers["x-confirm-delete"] !== id) return send({}, 403);
        let interval;
      try {
        interval = parseInterval(url.searchParams.get("interval") ?? "30");
      } catch (error) {
        return send({ error: error.message }, 400);
      }
      preparing.add(id);
        try {
          await rm(session.dir, { recursive: true });
          try {
            events ??= openEvents();
            deleteRecording(events, localNode().id, id);
            // Deleting here deletes the copy on the primary as well.
            queue("recording", id, "delete");
          } catch (error) {
            console.warn("Không xóa được phiên khỏi database:", error.message);
          }
          cache.delete(id);
          failed.delete(id);
          return send({});
        } finally {
          preparing.delete(id);
        }
      }
      if (["/start", "/stop", "/cancel", "/updateAuto", "/transfer"].includes(path) && !snapshot.online)
        return send({ error: offlineMessage }, 503);
      if (path === "/nodes") {
        const id = url.searchParams.get("id");
        const payload = {};
        if (url.searchParams.has("maxJobs")) payload.max_jobs = Number(url.searchParams.get("maxJobs"));
        if (url.searchParams.has("maxVideo")) payload.max_video = Number(url.searchParams.get("maxVideo"));
        if (url.searchParams.has("name")) payload.name = url.searchParams.get("name");
        if (url.searchParams.has("label")) payload.label = url.searchParams.get("label");
        if (url.searchParams.has("color")) payload.color = url.searchParams.get("color");
        if (url.searchParams.has("videoPriority")) payload.video_priority = Number(url.searchParams.get("videoPriority"));
        try {
          change("node", id, "set", payload);
          return send({});
        } catch (error) {
          return send({ error: error.message }, 400);
        }
      }
      // A command for one machine: prepare a video, or change its own settings.
      if (path === "/node-command") {
        if (!snapshot.online) return send({ error: offlineMessage }, 503);
        let body = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 256 * 1024) return send({ error: "Lệnh quá lớn." }, 413);
        }
        let command;
        try {
          command = JSON.parse(body);
        } catch {
          return send({ error: "Lệnh không hợp lệ." }, 400);
        }
        const result = await requestManager("remote", { node: url.searchParams.get("node") ?? "", command });
        return send(result, result.error ? 409 : 200);
      }
      if (path === "/transfer") {
        const result = await requestManager("transfer", { name: url.searchParams.get("name") ?? "", to: url.searchParams.get("to") ?? "" });
        return send(result, result.error ? 409 : 200);
      }
      if (path === "/stop" && url.searchParams.get("node")) {
        const result = await requestManager("stop", { node: url.searchParams.get("node"), name: url.searchParams.get("name") ?? "" });
        return send(result, result.error ? 409 : 200);
      }
      if (path === "/stop" || path === "/cancel") {
        const result = await requestManager(
          path.slice(1),
          url.searchParams.get("id") || "",
        );
        return send(result, result.error ? 404 : 200);
      }
      const name = url.searchParams
        .get("name")
        ?.match(
          /^(?:https:\/\/(?:www\.)?tiktok\.com\/)?@?(\w[\w.]{0,63})(?:\/live\/?(?:\?.*)?)?$/,
        )?.[1];
      const editing = path === "/updateAuto";
      // Any other POST reaching here is an endpoint this server does not know,
      // usually because the web server is older than the page.
      if (!editing && path !== "/start")
        return send({ error: "Máy chủ web chưa hỗ trợ thao tác này. Hãy khởi động lại pnpm run web." }, 404);
      if (!name) return send({ error: "Tên tài khoản không hợp lệ" }, 400);
      // Auto recording may be turned on while the channel is recording.
      if (
        (editing || (url.searchParams.get("when") ?? "now") === "now") &&
        [...jobs.values()].some(
          (j) => j.name.toLowerCase() === name.toLowerCase(),
        )
      )
        return send({ error: "Kênh này đang được ghi" }, 409);
      let interval, quality, previewMinutes;
      try {
        quality = parseQuality(url.searchParams.get("quality") ?? "best");
        if (quality === "none") previewMinutes = parsePreviewMinutes(url.searchParams.get("previewMinutes") ?? "10");
        interval = ["none", "audio"].includes(quality)
          ? 0
          : parseInterval(url.searchParams.get("interval") ?? "30");
      } catch (e) {
        return send({ error: e.message }, 400);
      }
      try {
        const mode = recordMode(url.searchParams);
        const adaptive = ["best", "hd", "sd"].includes(quality) &&
          url.searchParams.get("adaptive") === "true";
        const config = { quality, adaptive, interval, previewMinutes };
        const job = { name, ...config, mode };
        // Which machine records: one picked on the page, or "auto" by load.
        const machine = url.searchParams.get("node");
        if (machine && !editing) job.node = machine;
        if (!editing) {
          const { disk, options } = storage();
          const folder = options.find((o) => o.name === disk)?.folder;
          recordingRoot(disk, folder);
          Object.assign(job, { disk, folder });
        }
        const result = await requestManager(editing ? "updateAuto" : "start", job);
        if (result.error) return send(result, 409);
        try {
          // The machine picked for a new recording becomes the channel's machine.
          saveRecordingSettings({ channels: { [name]: machine && !editing ? { ...config, node: machine } : config } });
        } catch (error) {
          // The recorder already accepted the request. Do not prompt a duplicate start.
          console.error("Không lưu được cấu hình kênh", error.message);
          return send({ ...result, warning: "Đã nhận yêu cầu ghi nhưng không lưu được cấu hình kênh." });
        }
        return send(result);
      } catch (e) {
        return send({ error: e.message }, 400);
      }
    }
    if (path === "/channel-stats" || path === "/market-stats") {
      const user = url.searchParams.get("user");
      if (path === "/channel-stats" && !/^\w[\w.]{0,63}$/.test(user ?? "")) return send({}, 400);
      const days = Number(url.searchParams.get("days") ?? 0);
      if (!Number.isSafeInteger(days) || days < 0 || days > 3650) return send({}, 400);
      events ??= openEvents();
      // Coverage reads this machine's LIVE checks; other machines' arrive by sync.
      try {
        ingestSystem(events, localNode().id, systemFile());
      } catch {}
      const options = { days, active: new Set(jobs.keys()), db: events, nodeId: localNode().id };
      return send(path === "/market-stats"
        ? await marketStats(sessionIndex(), options)
        : await channelStats(user, sessionIndex(), options));
    }
    if (path === "/comments" && req.method === "GET") {
      const q = url.searchParams.get("q") ?? "";
      const channel = url.searchParams.get("channel") || null;
      if (q.length > 200 || (channel && !/^\w[\w.]{0,63}$/.test(channel))) return send({}, 400);
      await catchUp();
      return send(searchComments(events, { q, channel: channel?.toLowerCase(), limit: 50 }));
    }
    if (path === "/system-events" && req.method === "GET") {
      const channel = url.searchParams.get("channel") || undefined;
      if (channel && !/^\w[\w.]{0,63}$/.test(channel)) return send({}, 400);
      events ??= openEvents();
      try {
        ingestSystem(events, localNode().id, systemFile());
      } catch {}
      const names = nodeNames();
      return send({
        events: systemEvents(events, { channel: channel?.toLowerCase(), limit: 200 })
          .map((e) => ({ ...e, nodeName: names.get(e.node_id) ?? null })),
      });
    }
    if (path === "/viewer" && req.method === "GET") {
      const key = url.searchParams.get("key") ?? "";
      if (!/^(id|sec|name):\S{1,200}$/.test(key)) return send({}, 400);
      await catchUp();
      const history = viewerHistory(events, key);
      return history ? send(history) : send({ error: "Không tìm thấy người xem" }, 404);
    }
    if (
      path === "/sessions" ||
      path === "/live.m3u8" ||
      path === "/data" ||
      path === "/download"
    ) {
      const index = sessionIndex();
      const ids = [...index.keys()].sort((a, b) =>
        b.slice(b.indexOf("-")).localeCompare(a.slice(a.indexOf("-"))),
      );
      if (path === "/sessions" || path === "/live.m3u8") {
        const sessions = await describeAll(index, ids, jobs, interrupted);
        const grouped = lives(sessions, jobs);
        if (path === "/sessions") attachTotals(grouped, index);
        if (path === "/live.m3u8") {
          const group = grouped.find(
            (s) => s.id === url.searchParams.get("id"),
          );
          if (!group) return send({}, 404);
          const parts = await Promise.all(
            group.videoIds.map((id) => playlist(index.get(id).dir, id)),
          );
          if (!parts.length || parts.some((p) => !p.ms)) return send({}, 409);
          res.writeHead(200, {
            "Content-Type": "application/vnd.apple.mpegurl",
            "Cache-Control": "no-store",
          });
          return res.end(continuous(parts, group.videoIds.includes(group.activeId) || jobs.get(group.activeId)?.adaptive));
        }
        return send({
          ids,
          recordingSettings: readRecordingSettings(),
          channelNotes: readChannelNotes(),
          savedChannels: readSavedChannels(),
          pinnedChannels: readPinnedChannels(),
          liveStatus: snapshot.lives ?? {},
          node: snapshot.node,
          sync: snapshot.sync ?? null,
          nodes: snapshot.nodes ?? [],
          remoteJobs: snapshot.remoteJobs ?? [],
          takeovers: snapshot.takeovers ?? [],
          liveRound: snapshot.liveRound,
          supportsQuality: true,
          supportsAdaptive: !!snapshot.supportsAdaptive,
          active: [...jobs.keys()],
          recorderOnline: snapshot.online,
          plans: snapshot.plans,
          checks: snapshot.unavailable ? readChecks() : snapshot.checks,
          recordingConfigs: Object.fromEntries(
            snapshot.jobs.map(({ id, mode, quality, adaptive, interval, previewMinutes, disk, folder, takeover }) =>
              [id, { mode, quality, adaptive, interval, previewMinutes, disk, folder, ...(takeover ? { takeover } : {}) }],
            ),
          ),
          storage: storage(),
          sessions,
          lives: grouped,
        });
      }
      const id = url.searchParams.get("id");
      if (!ids.includes(id)) return send({}, 404);
      const dir = index.get(id).dir;
      // A finished session keeps interactions.jsonl packed; it is still offered
      // under its plain name and unpacked while downloading.
      // A finished session keeps interactions.jsonl packed (the primary packs
      // events.jsonl too); both are offered under their plain name.
      const available = files.filter((f) =>
        f === RAW ? interactionsFile(dir) : existsSync(join(dir, f)) || (f === "events.jsonl" && existsSync(join(dir, f + ".zst"))));
      if (path === "/download") {
        const f = url.searchParams.get("file");
        if (!available.includes(f)) return send({}, 404);
        res.setHeader(
          "Content-Disposition",
          'attachment; filename="' + id + "-" + f + '"',
        );
        return (f === RAW ? readInteractions(dir) : readPlainOrPacked(join(dir, f)))
          .on("error", () => res.destroy())
          .pipe(res);
      }
      const rows = await journalRows(id, dir, available);
      const mediaDir = join(dir, "media");
      const entries = await readdir(mediaDir).catch(() => []);
      const interval = Number(
        await readFile(join(mediaDir, "interval"), "utf8").catch(() => 0),
      );
      const answer = {
        media: {
          interval,
          music:
            available.includes("video.mkv") && !jobs.has(id)
              ? await musicData(dir)
              : null,
          ready: entries.includes("play.m3u8"),
          frames: entries.filter((f) => /^frame-\d{6,}\.jpg$/.test(f)).sort().concat(previewFrames(entries)),
          busy: preparing.has(id),
          failed: failed.has(id),
        },
        available,
      };
      // The rows go in as the journal's own lines: no copy of every row as an
      // object, and no second copy as JSON text.
      return send(null, 200, [Buffer.from(JSON.stringify(answer).slice(0, -1) + ',"rows":'), rows, Buffer.from("}")]);
    }
    // Machines and the tokens of their media sockets, for the web on the Mac.
    // Only over the api socket: the tokens never reach a browser.
    if (path === "/media-tokens" && req.method === "GET") {
      if (!apiMode || !viaSocket) return send({}, 404);
      const tokens = mediaTokens(stateDb());
      const reports = new Map(((await requestManager("list")).nodes ?? []).map((n) => [n.id, n]));
      return send({
        nodes: listNodes(stateDb()).filter((n) => !n.revoked_at && tokens[n.id])
          .map((n) => ({ id: n.id, name: n.name, role: n.role, token: tokens[n.id], socket: reports.get(n.id)?.mediaSocket ?? null })),
      });
    }
    // The api serves data, not the page.
    if (apiMode) return send({ error: "Máy này chỉ chạy api, mở web trên máy của bạn." }, 404);
    if (await serveAsset(path, req, res)) return;
    return send({}, 404);
  } catch {
    send({ error: "Không đọc được dữ liệu" }, 500);
  }
};
// pnpm run api (on osv): the same data on api.sock (0600) for the web on the
// Mac, without the page. LIVE_RECORDER_API_PORT adds a loopback TCP port for
// a server that refuses socket forwarding.
const server = createServer(handler);
const servers = [server];
if (apiMode) {
  const apiSocket = localNode().apiSocket || socketPath("api.sock");
  await listenSocket(server, apiSocket);
  console.log("api: " + resolve(apiSocket));
  if (Number(process.env.LIVE_RECORDER_API_PORT)) {
    const tcp = createServer(handler);
    servers.push(tcp);
    tcp.listen(Number(process.env.LIVE_RECORDER_API_PORT), "127.0.0.1", () =>
      console.log("api: http://127.0.0.1:" + process.env.LIVE_RECORDER_API_PORT));
  }
} else
  server.listen(Number(host.split(":")[1]), "127.0.0.1", () =>
    console.log("http://" + host),
  );
// Open browser connections and timers would keep the process alive: close
// them and exit. Writes to the databases are synchronous, so none is cut short.
for (const sig of ["SIGINT", "SIGTERM"])
  process.on(sig, () => {
    let open = servers.length;
    for (const s of servers) {
      s.close(() => --open || process.exit(0));
      s.closeAllConnections();
    }
    setTimeout(() => process.exit(0), 2000).unref();
  });
