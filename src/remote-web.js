import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { Readable } from "node:stream";
import { serveAsset } from "./assets.js";
import { localNode } from "./node.js";
import { base, dataPath, socketPath } from "./paths.js";
import { continuous, parsePlaylist } from "./cuts.js";
import { describeFiles, downloads, patchMedia, patchSession, regroup } from "./remote-media.js";
import { Tunnel } from "./tunnel.js";
import { joinUrl, unixFetch } from "./unix-fetch.js";
import { parseApi } from "./web-config.js";

// The web on the Mac. The page is served from here; data comes from the api
// on osv (pnpm run api) through an SSH tunnel this process holds, and media
// (thumbnails, frames, HLS, the journal of a LIVE) from the read-only media
// socket of the machine that recorded it, through tunnels opened on demand.
// Answers are kept: JSON by ETag in memory, pictures on disk (about 2 GB),
// never video and never a command. When osv cannot be reached the page shows
// the last answers and changes nothing.

process.chdir(base);
const node = localNode();
const config = node.web ?? {};
const port = Number(process.env.PORT || 7450);
const cacheDir = config.cacheDir ?? dataPath("web-cache");
const cacheBytes = Number(config.cacheBytes) || 2 * 1024 ** 3;
const followEvery = Number(process.env.LIVE_RECORDER_FOLLOW_MS) || 2000;
const refreshEvery = 60000;
await mkdir(cacheDir, { recursive: true, mode: 0o700 });

const api = parseApi(config.api);
const apiTunnel = api.ssh
  ? new Tunnel({ name: "api", ...api.ssh, remotePort: config.apiPort, local: socketPath("w-api.sock") }).start()
  : null;
apiTunnel?.on("state", (s) => {
  if (s.state === "up") console.log(`Tunnel api tới ${s.host}: đã mở (${s.mode})`);
  if (s.state === "down" && s.attempts === 1) console.error(`Tunnel api tới ${s.host}: ${s.error}`);
});
const apiUrl = () => (apiTunnel ? apiTunnel.url : api.direct);

// The api's state as the page shows it: online, or since when it is not.
const link = { online: false, since: Date.now(), error: "Đang kết nối", checkedAt: 0 };
function mark(ok, error) {
  if (ok !== link.online) link.since = Date.now();
  link.online = ok;
  link.error = ok ? null : error;
  link.checkedAt = Date.now();
}

// A tunnel that is still opening is worth a short wait.
async function opening(tunnel, ms = 10000) {
  for (const end = Date.now() + ms; tunnel?.state === "starting" && Date.now() < end; )
    await new Promise((r) => setTimeout(r, 100));
}
async function apiFetch(path, init = {}) {
  await opening(apiTunnel);
  const url = apiUrl();
  if (!url) throw Error(apiTunnel?.error ?? "Tunnel tới máy chính chưa mở");
  const response = await unixFetch(joinUrl(url, path), {
    ...init, headers: { host: "127.0.0.1", ...(init.headers ?? {}) }, signal: init.signal ?? AbortSignal.timeout(20000),
  });
  mark(true);
  return response;
}

// Media sockets of every machine: { id, name, role, token, socket, url() }.
const gateways = new Map();
const hostFor = (n) => config.hosts?.[n.name] ?? config.hosts?.[n.id] ?? (n.role === "primary" && api.ssh ? api.ssh.host : n.name);
async function refreshGateways() {
  let list;
  try {
    list = (await (await apiFetch("/media-tokens")).json()).nodes ?? [];
  } catch {
    return;
  }
  const seen = new Set();
  for (const n of list) {
    seen.add(n.id);
    const old = gateways.get(n.id);
    if (n.id === node.id) {
      // This machine's own recorder: its socket is right here.
      const own = node.mediaSocket || socketPath("media.sock");
      gateways.set(n.id, { ...n, token: node.mediaToken ?? n.token, url: () => (existsSync(own) ? "unix:" + own : null) });
      continue;
    }
    if (!n.socket) continue;
    const host = hostFor(n);
    if (old?.tunnel && old.socket === n.socket && old.host === host) {
      Object.assign(old, { token: n.token, name: n.name, role: n.role });
      continue;
    }
    await old?.tunnel?.stop();
    try {
      const tunnel = new Tunnel({ name: "m" + n.id.slice(0, 8), host, remote: n.socket, local: socketPath("w-m-" + n.id.slice(0, 8) + ".sock") }).start();
      gateways.set(n.id, { ...n, host, tunnel, url: () => tunnel.url });
    } catch (error) {
      gateways.set(n.id, { ...n, host, error: error.message, url: () => null });
    }
  }
  for (const [id, g] of gateways)
    if (!seen.has(id)) {
      await g.tunnel?.stop();
      gateways.delete(id);
    }
}

async function gatewayFetch(g, path, init = {}) {
  await opening(g.tunnel, 5000);
  const url = g.url();
  if (!url) throw Error(g.tunnel?.error ?? g.error ?? "Chưa mở được kết nối tới " + g.name);
  return unixFetch(joinUrl(url, path), {
    ...init, headers: { authorization: "Bearer " + g.token, ...(init.headers ?? {}) }, signal: init.signal ?? AbortSignal.timeout(20000),
  });
}

// Which machine has a session's file: this one first, then the others.
const located = new Map();
async function locate(id, file) {
  const key = id + "\n" + (file ?? "");
  const hit = located.get(key);
  if (hit && Date.now() - hit.at < 600000 && gateways.has(hit.node)) return gateways.get(hit.node);
  const order = [...gateways.values()].sort((a, b) => (b.id === node.id) - (a.id === node.id));
  for (const g of order) {
    try {
      const response = await gatewayFetch(g, "/v1/files/" + encodeURIComponent(id), { signal: AbortSignal.timeout(5000) });
      if (!response.ok) continue;
      const { files } = await response.json();
      if (file && !files.some((f) => f.name === file)) continue;
      located.set(key, { node: g.id, at: Date.now() });
      return g;
    } catch {}
  }
  return null;
}

// Sessions osv keeps only a copy of (recorded on fd or another machine): the
// video, the playlist and the pictures are on the machine that recorded them.
// What that machine has is asked in the background while /sessions is
// served, and again before /data and /live.m3u8, so the page can play the
// video and a LIVE straight from there.
const where = new Map(); // session id -> machine id, from the last /sessions
const liveIds = new Set(); // still being recorded on that machine
const groups = new Map(); // session id -> its LIVE in the last /sessions
let reportedPreparing = new Set(); // playlists the machines say they are making
const asked = new Map(); // session id -> when this web asked for a playlist
const remote = new Map(); // session id -> { d, at, ok, pending }
function remoteGateway(id) {
  const g = gateways.get(where.get(id));
  return g && g.role !== "primary" ? g : null;
}
const preparingRemote = (id, ready) =>
  reportedPreparing.has(id) || (!ready && Date.now() - (asked.get(id) ?? 0) < 60000);

// At most four questions at a time to the other machines.
let asking = 0;
const waiting = [];
async function limited(fn) {
  while (asking >= 4) await new Promise((resolve) => waiting.push(resolve));
  asking++;
  try {
    return await fn();
  } finally {
    asking--;
    waiting.shift()?.();
  }
}

async function readRemote(g, id, live) {
  const path = "/v1/files/" + encodeURIComponent(id);
  const response = await gatewayFetch(g, path, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) {
    await response.body?.cancel();
    throw Error("HTTP " + response.status);
  }
  const { files = [] } = await response.json();
  const names = new Set(files.map((f) => f.name));
  const text = async (name) => {
    if (!names.has(name)) return "";
    const r = await gatewayFetch(g, path + "/" + name, { signal: AbortSignal.timeout(5000) });
    if (r.ok) return r.text();
    await r.body?.cancel();
    return "";
  };
  const playlist = parsePlaylist(await text("media/play.m3u8"), id);
  const interval = Number(await text("media/interval")) || 0;
  return { ...describeFiles(files, { playMs: playlist.ms, live }), interval, playlist };
}

// What the recording machine has of a session, no older than maxAge. A
// recording still running is asked every few seconds, a finished one every
// half hour, and a machine that did not answer again after 30 seconds.
function remoteInfo(id, { maxAge } = {}) {
  const g = remoteGateway(id);
  if (!g) return Promise.resolve(null);
  const live = liveIds.has(id);
  const age = maxAge ?? (live || preparingRemote(id, false) ? 5000 : 1800000);
  let entry = remote.get(id);
  if (!entry) remote.set(id, (entry = { at: 0 }));
  if (Date.now() - entry.at < (entry.ok ? age : Math.min(age, 30000))) return Promise.resolve(entry.d ?? null);
  entry.pending ??= limited(() => readRemote(g, id, live))
    .then((d) => Object.assign(entry, { d, ok: true }), () => Object.assign(entry, { ok: false }))
    .then(() => entry.d ?? null)
    .finally(() => Object.assign(entry, { at: Date.now(), pending: null }));
  return entry.pending;
}

// /sessions from osv, with the video, length and pictures of the sessions
// another machine has, as far as they are known now. The rest comes on the
// next refresh of the page.
function patchSessions(data) {
  where.clear();
  liveIds.clear();
  groups.clear();
  for (const s of data.sessions ?? [])
    if (s.disk === "archive" && s.node) {
      where.set(s.id, s.node);
      if (s.status === "remote") liveIds.add(s.id);
    }
  reportedPreparing = new Set((data.nodes ?? []).flatMap((n) => n.local?.preparing ?? []));
  const patch = (s) => {
    if (!remoteGateway(s.id)) return false;
    void remoteInfo(s.id);
    patchSession(s, remote.get(s.id)?.d);
    return true;
  };
  for (const s of data.sessions ?? []) patch(s);
  for (const group of data.lives ?? []) {
    if ((group.sources ?? []).map(patch).some(Boolean)) regroup(group);
    for (const s of group.sources ?? []) groups.set(s.id, group);
    groups.set(group.id, group);
  }
  for (const id of remote.keys()) if (!where.has(id)) remote.delete(id);
  for (const id of asked.keys()) if (!where.has(id)) asked.delete(id);
}

// /data from osv, with the playlist, frames and files of the machine that
// has the session.
async function patchData(id, body) {
  const d = await remoteInfo(id, { maxAge: 3000 });
  if (!d) return body;
  return Buffer.from(JSON.stringify(patchMedia(JSON.parse(body), d, preparingRemote(id, d.ready))));
}

// One playlist for the recordings of a LIVE, like osv's /live.m3u8, when a
// part of it is on another machine.
async function livePlaylist(req, res, url) {
  const group = groups.get(url.searchParams.get("id") ?? "");
  if (!group?.videoIds?.some((v) => remoteGateway(v))) return proxyJson(req, res, url);
  const active = (group.sources ?? []).some((s) => liveIds.has(s.id)) || group.videoIds.includes(group.activeId);
  const parts = await Promise.all(group.videoIds.map(async (v) => {
    if (remoteGateway(v)) return (await remoteInfo(v, { maxAge: active ? 2000 : undefined }))?.playlist;
    const response = await apiFetch("/media/" + encodeURIComponent(v) + "/play.m3u8").catch(() => null);
    if (response?.ok) return parsePlaylist(await response.text(), v);
    await response?.body?.cancel();
    return null;
  }));
  if (!parts.length || parts.some((p) => !p?.ms)) return json(res, {}, 409);
  res.writeHead(200, { "Content-Type": "application/vnd.apple.mpegurl", "Cache-Control": "no-store" });
  res.end(continuous(parts, active));
}

// A file of a session, from osv if it has it, otherwise from the machine
// that recorded it.
async function download(req, res, url) {
  const id = url.searchParams.get("id") ?? "";
  const file = url.searchParams.get("file") ?? "";
  const g = remoteGateway(id);
  if (!g || !downloads.includes(file)) return proxyJson(req, res, url);
  const fromOsv = await apiFetch(url.pathname + url.search).catch(() => null);
  if (fromOsv?.ok) return pipe(res, fromOsv);
  await fromOsv?.body?.cancel();
  const response = await gatewayFetch(g, `/v1/files/${encodeURIComponent(id)}/${file}`, { signal: AbortSignal.timeout(60000) }).catch(() => null);
  if (!response?.ok) {
    await response?.body?.cancel();
    return json(res, { error: "Không đọc được tệp từ " + g.name }, response ? response.status : 502);
  }
  res.setHeader("Content-Disposition", 'attachment; filename="' + id + "-" + file + '"');
  pipe(res, response);
}

// JSON answers by ETag. The newest 500 are kept.
const jsonCache = new Map();
function remember(key, entry) {
  jsonCache.delete(key);
  jsonCache.set(key, entry);
  while (jsonCache.size > 500) jsonCache.delete(jsonCache.keys().next().value);
}

// Pictures on disk, the least recently used dropped beyond cacheBytes.
const imageFile = (key) => join(cacheDir, createHash("sha1").update(key).digest("hex") + ".jpg");
let pruning = null;
async function prune() {
  pruning ??= (async () => {
    const files = [];
    for (const name of await readdir(cacheDir).catch(() => [])) {
      const info = await stat(join(cacheDir, name)).catch(() => null);
      if (info) files.push({ name, size: info.size, used: info.mtimeMs });
    }
    let total = files.reduce((sum, f) => sum + f.size, 0);
    for (const f of files.sort((a, b) => a.used - b.used)) {
      if (total <= cacheBytes) break;
      await rm(join(cacheDir, f.name), { force: true });
      total -= f.size;
    }
  })().finally(() => (pruning = null));
  return pruning;
}

const json = (res, obj, status = 200) => {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(obj));
};
const offline = () => "Mất kết nối máy chính" + (link.error ? ": " + link.error : "") + ". Đang xem dữ liệu đã lưu, chưa sửa được gì.";

// The page reads this next to /sessions: the machine bar and the read-only state.
function remoteState() {
  return {
    online: link.online, since: link.since, error: link.error,
    api: apiTunnel?.status() ?? { name: "api", state: "up", url: api.direct },
    media: [...gateways.values()].map((g) => ({
      id: g.id, name: g.name, state: g.id === node.id ? (g.url() ? "up" : "down") : g.tunnel?.status().state ?? "down",
      error: g.tunnel?.error ?? g.error ?? null,
    })),
    node: { id: node.id, name: node.name },
  };
}

async function proxyJson(req, res, url) {
  const key = url.pathname + url.search;
  const cached = jsonCache.get(key);
  let body;
  let fromCache = false;
  try {
    const response = await apiFetch(key, { headers: cached?.etag ? { "if-none-match": cached.etag } : {} });
    if (response.status === 304 && cached) body = cached.body;
    else {
      body = Buffer.from(await response.arrayBuffer());
      const type = response.headers.get("content-type") ?? "";
      if (!response.ok || !type.includes("json")) {
        res.writeHead(response.status, { "Content-Type": type || "application/octet-stream", "Cache-Control": "no-store" });
        return res.end(body);
      }
      const etag = response.headers.get("etag");
      if (etag && body.length < 8 * 1024 * 1024) remember(key, { etag, body, at: Date.now() });
    }
  } catch (error) {
    mark(false, error.cause?.code ?? error.message);
    if (!cached) return json(res, { error: offline() }, 503);
    body = cached.body;
    fromCache = true;
  }
  // /sessions carries the state of the link for the machine bar.
  if (url.pathname === "/data" && remoteGateway(url.searchParams.get("id"))) {
    try {
      body = await patchData(url.searchParams.get("id"), body);
    } catch {}
  }
  if (url.pathname === "/sessions") {
    const data = JSON.parse(body);
    patchSessions(data);
    data.remote = { ...remoteState(), cachedAt: fromCache ? cached.at : null };
    // A stale answer cannot record or stop anything.
    if (fromCache) data.online = false;
    return json(res, data);
  }
  res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store", ...(fromCache ? { "X-Recorder-Offline": "1" } : {}) });
  res.end(body);
}

async function proxyPost(req, res, url) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  // HLS for a video on another machine: that machine prepares it.
  if (url.pathname === "/prepare") {
    const id = url.searchParams.get("id") ?? "";
    const g = await locate(id, "video.mkv");
    if (g && g.role !== "primary") {
      try {
        const response = await apiFetch("/node-command?node=" + encodeURIComponent(g.id), {
          method: "POST", headers: { "x-recorder": "1", "content-type": "application/json" },
          body: JSON.stringify({ type: "prepare", id, interval: url.searchParams.get("interval") ?? "30" }),
        });
        if (response.ok) {
          asked.set(id, Date.now());
          if (remote.has(id)) remote.get(id).at = 0;
        }
        return json(res, await response.json(), response.status);
      } catch (error) {
        mark(false, error.message);
        return json(res, { error: offline() }, 503);
      }
    }
  }
  try {
    const response = await apiFetch(url.pathname + url.search, {
      method: "POST",
      headers: { "x-recorder": req.headers["x-recorder"] ?? "", "content-type": req.headers["content-type"] ?? "application/json" },
      body: body.length ? body : undefined,
    });
    res.writeHead(response.status, { "Content-Type": response.headers.get("content-type") ?? "application/json", "Cache-Control": "no-store" });
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    mark(false, error.message);
    json(res, { error: offline() }, 503);
  }
}

// Pictures: from the api (osv has thumbnails and avatars of every machine),
// otherwise from the machine that recorded. Kept on disk.
async function picture(req, res, url) {
  const key = url.pathname + url.search;
  const file = imageFile(key);
  const info = await stat(file).catch(() => null);
  // Frames never change; thumbnails and avatars are checked every 10 minutes.
  const fixed = /\/(preview-\d{12}|frame-\d{6,})\.jpg$/.test(url.pathname);
  const send = async (buffer) => {
    res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=600" });
    res.end(buffer);
  };
  if (info && (fixed || Date.now() - info.mtimeMs < 600000)) {
    const now = new Date();
    await utimes(file, now, fixed ? now : info.mtime).catch(() => {});
    return send(await readFile(file));
  }
  let buffer = null;
  try {
    const response = await apiFetch(key);
    if (response.ok) buffer = Buffer.from(await response.arrayBuffer());
  } catch (error) {
    mark(false, error.message);
  }
  const media = /^\/media\/([\w.-]+)\/(.+)$/.exec(url.pathname);
  if (!buffer && media) {
    const g = remoteGateway(media[1]) ?? (await locate(media[1], "media/" + media[2]));
    if (g) {
      const response = await gatewayFetch(g, `/v1/files/${encodeURIComponent(media[1])}/media/${media[2]}`).catch(() => null);
      if (response?.ok) buffer = Buffer.from(await response.arrayBuffer());
    }
  }
  if (buffer) {
    await writeFile(file, buffer, { mode: 0o600 });
    void prune();
    return send(buffer);
  }
  if (info) return send(await readFile(file));
  json(res, {}, 404);
}

// HLS of a video: straight from the machine that has it, never kept here.
async function video(req, res, url, session, name) {
  const g = remoteGateway(session) ?? (await locate(session, "media/" + name));
  if (!g) {
    // Maybe osv has it under its own /media route.
    try {
      const response = await apiFetch(url.pathname, { headers: req.headers.range ? { range: req.headers.range } : {} });
      return pipe(res, response);
    } catch {
      return json(res, {}, 404);
    }
  }
  const response = await gatewayFetch(g, `/v1/files/${encodeURIComponent(session)}/media/${name}`, {
    headers: req.headers.range ? { range: req.headers.range } : {},
  }).catch(() => null);
  if (!response) return json(res, { error: "Không đọc được video từ " + g.name }, 502);
  pipe(res, response);
}

function pipe(res, response) {
  const headers = { "Cache-Control": "no-store" };
  for (const key of ["content-type", "content-length", "content-range", "accept-ranges", "content-disposition"])
    if (response.headers.get(key)) headers[key] = response.headers.get(key);
  res.writeHead(response.status, headers);
  if (!response.body) return res.end();
  Readable.fromWeb(response.body).on("error", () => res.destroy()).pipe(res);
}

// Recordings running on every machine, with their ids, for "Đang LIVE".
async function liveNow() {
  const out = [];
  await Promise.all([...gateways.values()].map(async (g) => {
    try {
      const response = await gatewayFetch(g, "/v1/status", { signal: AbortSignal.timeout(5000) });
      if (!response.ok) return;
      const status = await response.json();
      for (const job of status.jobs) out.push({ ...job, node: g.id, nodeName: g.name, direct: true });
    } catch {}
  }));
  return out.sort((a, b) => (b.started ?? 0) - (a.started ?? 0));
}

// Following a LIVE: new lines of events.jsonl, every two seconds, as
// server-sent events. From the recording machine when it can be reached,
// otherwise from osv's copy, which is up to 30 seconds behind.
async function follow(req, res, url) {
  const id = url.searchParams.get("id") ?? "";
  if (!/^[\w.-]+$/.test(id)) return json(res, {}, 400);
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
  let offset = null;
  let closed = false;
  let source = null;
  req.on("close", () => (closed = true));
  const emit = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  const lines = (text, start) => {
    // The first read starts in the middle of a line: drop it.
    const all = text.split("\n");
    const rest = all.pop();
    if (start && offset === null) all.shift();
    return { lines: all.filter(Boolean), rest };
  };
  while (!closed) {
    let got = null;
    const g = await locate(id, "events.jsonl").catch(() => null);
    if (g) {
      try {
        if (offset === null) {
          const head = await gatewayFetch(g, `/v1/files/${encodeURIComponent(id)}/events.jsonl`, { method: "HEAD" });
          const size = Number(head.headers.get("content-length")) || 0;
          offset = Math.max(0, size - 64 * 1024);
          const first = offset;
          const response = await gatewayFetch(g, `/v1/files/${encodeURIComponent(id)}/events.jsonl`, { headers: { range: `bytes=${first}-` } });
          const text = response.status === 206 || response.status === 200 ? await response.text() : "";
          offset = null;
          const { lines: found, rest } = lines(text, first > 0);
          offset = first + Buffer.byteLength(text) - Buffer.byteLength(rest);
          got = { source: g.name, lines: found, direct: true };
        } else {
          const response = await gatewayFetch(g, `/v1/files/${encodeURIComponent(id)}/events.jsonl`, { headers: { range: `bytes=${offset}-` } });
          if (response.status === 416) got = { source: g.name, lines: [], direct: true };
          else if (response.ok) {
            const text = await response.text();
            const cut = text.lastIndexOf("\n") + 1;
            offset += Buffer.byteLength(text.slice(0, cut));
            got = { source: g.name, lines: text.slice(0, cut).split("\n").filter(Boolean), direct: true };
          }
        }
      } catch {}
    }
    if (!got) {
      // osv's copy: catch up from the same byte offset.
      try {
        const response = await apiFetch(`/journal?id=${encodeURIComponent(id)}&from=${offset ?? 0}`);
        if (response.ok) {
          const data = await response.json();
          if (offset === null && data.size > 64 * 1024) {
            const again = await (await apiFetch(`/journal?id=${encodeURIComponent(id)}&from=${data.size - 64 * 1024}`)).json();
            const { lines: found } = lines(again.text, true);
            offset = again.to;
            got = { source: "osv", lines: found, direct: false };
          } else {
            offset = data.to;
            got = { source: "osv", lines: data.text.split("\n").filter(Boolean), direct: false };
          }
        }
      } catch (error) {
        mark(false, error.message);
      }
    }
    if (got) {
      if (got.source !== source || got.direct !== source?.direct) emit("source", { name: got.source, direct: got.direct });
      source = got.source;
      if (got.lines.length) emit("lines", got.lines);
    } else emit("source", { name: null, direct: false, error: "Không đọc được nhật ký phiên này" });
    res.write(": ping\n\n");
    await new Promise((r) => setTimeout(r, followEvery));
  }
  res.end();
}

const loopback = /^(127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/;
const server = createServer(async (req, res) => {
  if (!loopback.test(req.headers.host ?? "") || (req.headers.origin && req.headers.origin !== "http://" + req.headers.host))
    return json(res, {}, 403);
  try {
    const url = new URL(req.url, "http://127.0.0.1:" + port);
    const path = url.pathname;
    if (req.method === "GET" && (await serveAsset(path, req, res))) return;
    if (req.method === "POST") {
      if (req.headers["x-recorder"] !== "1") return json(res, {}, 403);
      return proxyPost(req, res, url);
    }
    if (req.method !== "GET") return json(res, {}, 405);
    if (path === "/remote") return json(res, remoteState());
    if (path === "/live-now") return json(res, { jobs: await liveNow(), remote: remoteState() });
    if (path === "/follow") return follow(req, res, url);
    if (path === "/live.m3u8") return livePlaylist(req, res, url);
    if (path === "/download") return download(req, res, url);
    const media = /^\/media\/([\w.-]+)\/(play\.m3u8|play\d+\.ts)$/.exec(path);
    if (media) return video(req, res, url, media[1], media[2]);
    if (/^\/media\/[\w.-]+\/[\w.-]+\.jpg$/.test(path) || path === "/account/avatar") return picture(req, res, url);
    return proxyJson(req, res, url);
  } catch (error) {
    if (!res.headersSent) json(res, { error: "Không đọc được dữ liệu: " + error.message }, 500);
    else res.destroy();
  }
});

server.listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port + " (dữ liệu từ máy chính qua api)"));
// Media tunnels follow the machines osv knows about.
const ready = async () => {
  for (let i = 0; i < 150 && !apiUrl(); i++) await new Promise((r) => setTimeout(r, 200));
  await refreshGateways();
};
void ready();
const timer = setInterval(() => void refreshGateways(), refreshEvery);
timer.unref();
// A quiet page still learns when osv comes back.
const ping = setInterval(() => apiFetch("/media-tokens", { method: "HEAD" }).then((r) => r.body?.cancel()).catch((e) => mark(false, e.message)), 15000);
ping.unref();

for (const sig of ["SIGINT", "SIGTERM"])
  process.on(sig, async () => {
    server.close();
    server.closeAllConnections();
    await Promise.all([apiTunnel?.stop(), ...[...gateways.values()].map((g) => g.tunnel?.stop())]);
    process.exit(0);
  });
