import { createHash, timingSafeEqual } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { chmod, readdir, stat, statfs, unlink } from "node:fs/promises";
import { createServer } from "node:http";
import { createConnection } from "node:net";
import { join } from "node:path";
import { indexSessions } from "./storage.js";

// Read-only media of the recordings on this machine, for the web on another
// machine: status of running recordings, file lists, and files with Range (to
// seek in video and read new lines of a journal being written). Small on
// purpose so the recorder rarely needs a restart for it. Listens on a Unix
// socket readable by this account only, reached through an SSH tunnel, and
// needs the machine's media_token.
export const MEDIA_VERSION = "1";
export const folderPattern = /^\w[\w.]*-\d{4}-\d\d-\d\dT[\d.-]+Z-\w{6}$/;
export const mediaFile = new RegExp(
  "^(audio\\.m4a|video\\.mkv|music\\.json|minutes\\.csv|stats\\.csv|events\\.jsonl|participants(-supplement)?\\.json|" +
  "interactions\\.jsonl(\\.zst)?|summary\\.json|" +
  "media/(avatar\\.jpg|thumbnail\\.jpg|preview-\\d{12}\\.jpg|play\\.m3u8|play\\d+\\.ts|frame-\\d{6,}\\.jpg|interval))$",
);
const types = {
  jpg: "image/jpeg", m3u8: "application/vnd.apple.mpegurl", ts: "video/mp2t", mkv: "video/x-matroska",
  m4a: "audio/mp4", json: "application/json", jsonl: "application/x-ndjson", csv: "text/csv", zst: "application/zstd",
};

const digest = (value) => createHash("sha256").update(String(value)).digest();
export function tokenMatches(given, expected) {
  return !!given && !!expected && timingSafeEqual(digest(given), digest(expected));
}

// "bytes=100-" or "bytes=100-199" for a file of size bytes.
export function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!match || (!match[1] && !match[2])) return null;
  let start, end;
  if (!match[1]) {
    start = Math.max(0, size - Number(match[2]));
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  }
  if (start >= size || end < start) return { unsatisfiable: true };
  return { start, end };
}

async function listFiles(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const name = entry.isDirectory() && entry.name === "media" ? null : entry.name;
    if (entry.isFile() && mediaFile.test(name)) out.push({ name, size: (await stat(join(dir, name))).size });
  }
  for (const entry of await readdir(join(dir, "media"), { withFileTypes: true }).catch(() => [])) {
    const name = "media/" + entry.name;
    if (entry.isFile() && mediaFile.test(name)) out.push({ name, size: (await stat(join(dir, name))).size });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// jobs(): recordings running now, [{ id, name, quality, started, dir }].
// root(): folder that new recordings go to, for the free space.
export async function startMediaGateway({ socket, token, node, jobs = () => [], root, sessions = indexSessions }) {
  const server = createServer(async (req, res) => {
    const send = (status, body) => {
      if (res.headersSent) return res.destroy();
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(body));
    };
    try {
      const given = /^Bearer (\S{20,200})$/.exec(req.headers.authorization ?? "")?.[1];
      if (!tokenMatches(given, token())) return send(401, { error: "media_token không hợp lệ." });
      if (req.method !== "GET" && req.method !== "HEAD") return send(405, {});
      const url = new URL(req.url, "http://media");
      const path = url.pathname;
      if (path === "/v1/status") {
        let free = null;
        try {
          const target = root?.();
          if (target) {
            const { bavail, bsize } = await statfs(target);
            free = bavail * bsize;
          }
        } catch {}
        const running = await Promise.all(jobs().map(async (j) => ({
          id: j.id, name: j.name, quality: j.quality, started: j.started ?? null,
          hls: !!j.dir && existsSync(join(j.dir, "media", "play.m3u8")),
          journal: (await stat(join(j.dir ?? "", "events.jsonl")).catch(() => null))?.size ?? 0,
        })));
        return send(200, { version: MEDIA_VERSION, node, jobs: running, free, now: Date.now() });
      }
      const match = /^\/v1\/files\/([^/]+)(?:\/(.+))?$/.exec(path);
      if (!match) return send(404, { error: "Không có điểm cuối này." });
      const session = decodeURIComponent(match[1]);
      if (!folderPattern.test(session)) return send(400, { error: "Tên phiên không hợp lệ." });
      const dir = sessions().get(session)?.dir;
      if (!dir) return send(404, { error: "Không có phiên này trên máy." });
      if (!match[2]) return send(200, { session, files: await listFiles(dir) });
      const name = decodeURIComponent(match[2]);
      if (!mediaFile.test(name)) return send(400, { error: "Tệp không hợp lệ." });
      const file = join(dir, name);
      const info = await stat(file).catch(() => null);
      if (!info?.isFile()) return send(404, {});
      const headers = {
        "Content-Type": types[name.split(".").pop()] ?? "application/octet-stream",
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store",
        "Last-Modified": info.mtime.toUTCString(),
      };
      const range = req.headers.range ? parseRange(req.headers.range, info.size) : null;
      if (range?.unsatisfiable) {
        res.writeHead(416, { ...headers, "Content-Range": `bytes */${info.size}` });
        return res.end();
      }
      if (range) {
        res.writeHead(206, { ...headers, "Content-Range": `bytes ${range.start}-${range.end}/${info.size}`, "Content-Length": range.end - range.start + 1 });
        if (req.method === "HEAD") return res.end();
        return createReadStream(file, range).on("error", () => res.destroy()).pipe(res);
      }
      res.writeHead(200, { ...headers, "Content-Length": info.size });
      if (req.method === "HEAD") return res.end();
      return createReadStream(file).on("error", () => res.destroy()).pipe(res);
    } catch (error) {
      send(500, { error: error.message });
    }
  });
  await listenSocket(server, socket);
  return server;
}

// A stale socket from a killed process is removed first; the file is made
// readable by this account only.
export async function listenSocket(server, socket) {
  if (existsSync(socket)) {
    const alive = await new Promise((resolve) => {
      const probe = createConnection(socket);
      probe.once("connect", () => (probe.destroy(), resolve(true)));
      probe.once("error", () => resolve(false));
    });
    if (alive) throw Error(socket + " đang được một tiến trình khác dùng.");
    await unlink(socket).catch(() => {});
  }
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(socket, () => {
      server.off("error", reject);
      resolve();
    });
  });
  await chmod(socket, 0o600);
}
