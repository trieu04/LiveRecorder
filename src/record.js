import { TikTokLiveConnection } from "tiktok-live-connector";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, statSync } from "node:fs";
import { createInterface } from "node:readline";
import { AdaptiveQuality } from "./adaptive.js";
import { basename, dirname, join } from "node:path";
import { recordingRoot } from "./storage.js";
import { journal, analyze, types } from "./analysis.js";
import { compressInteractions } from "./interactions.js";

import { roomImages, prepare, parseInterval, firstFrameArgs, parseQuality, adaptiveSources, selectSource } from "./media.js";
import { parsePreviewMinutes, watchPreviews } from "./previews.js";
const arg = process.argv[2];
if (arg === "--analyze" && process.argv[3]) {
  console.log(await analyze(process.argv[3]));
  process.exit(0);
}
const quality = parseQuality(process.argv[4]);
const dataOnly = quality === "none";
const audioOnly = quality === "audio";
const previewFlag = "--preview-minutes=";
const previewMinutes = dataOnly
  ? parsePreviewMinutes(process.argv.find(a => a.startsWith(previewFlag))?.slice(previewFlag.length))
  : 0;
const interval = dataOnly || audioOnly ? 0 : parseInterval(process.argv[3]);
const name = arg?.match(
  /^(?:https:\/\/(?:www\.)?tiktok\.com\/)?@?([\w.]+)(?:\/live\/?(?:\?.*)?)?$/,
)?.[1];
if (!name) {
  console.error("pnpm start @username [interval] [best|hd|sd|low|audio|none] [--adaptive] [--preview-minutes=10] | pnpm start --analyze <folder>");
  process.exit(2);
}
let dir =
  process.env.LIVE_RECORDER_DIR ??
  mkdtempSync(
    join(
      recordingRoot(),
      name + "-" + new Date().toISOString().replaceAll(":", "-") + "-",
    ),
  );
console.log(dir);
const started = Date.now();
let log = journal(dir, quality);
const live = new TikTokLiveConnection(name, { processInitialData: false });
let output = join(dir, audioOnly ? "audio.m4a" : "video.mkv");
const images = new AbortController();
let connected = false;
let mediaTask, mediaTimer, watchdog, restart, adaptive, room;
let part = { writing: true };
const saving = new Set();
let child,
  timer,
  stopping = false,
  disconnected = false;
log("start");
async function finish(reason, failed = false) {
  if (stopping) return;
  stopping = true;
  images.abort();
  clearInterval(watchdog);
  clearTimeout(restart);
  clearInterval(timer);
  if (
    child &&
    child.exitCode === null &&
    child.signalCode === null &&
    child.pid
  ) {
    const closed = new Promise((resolve) => child.once("close", resolve));
    child.kill("SIGINT");
    const timeout = setTimeout(() => child.kill("SIGKILL"), 8000);
    await closed;
    clearTimeout(timeout);
  }
  part.writing = false;
  clearInterval(mediaTimer);
  const missing = dataOnly
    ? !connected
    : !statSync(output, { throwIfNoEntry: false })?.size;
  log("stop", { reason });
  live.disconnect().catch(() => {});
  if (!missing && !dataOnly && !audioOnly) await (mediaTask ?? startMedia());
  await Promise.all(saving);
  await analyze(dir); // summary.json holds the stats; keep the console quiet.
  await pack(dir);
  if (missing) console.error("Chưa ghi được phiên LIVE.");
  process.exit(failed || missing || disconnected ? 1 : 0);
}
// The interaction archive is only appended while recording, so pack it once
// the folder is finished. Failure keeps the plain file readable.
function pack(folder) {
  return compressInteractions(folder).catch((error) =>
    console.warn("Không nén được interactions.jsonl:", error.message));
}
function startMedia(current = part, journalLog = log) {
  return prepare(dir, interval, () => current.writing).catch((err) => {
    console.error("Lỗi tạo bản phát", err.message);
    journalLog("mediaError");
  });
}
if (process.send) process.on("disconnect", () => finish("recorderExit"));
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
  process.on(signal, () => finish(signal));
for (const type of [...types, "roomUser"])
  live.on(type, (e) => {
    if (!stopping) log(type, e);
  });
live.on("error", () => {
  if (!stopping) {
    log("connectionError");
    console.warn("Lỗi kết nối TikTok");
  }
});
live.on("streamEnd", () => finish("streamEnd"));
live.on("disconnected", () => {
  if (stopping) return;
  disconnected = true;
  log("disconnected");
  if (dataOnly) return finish("disconnected", true);
  console.warn("Mất kết nối tương tác. Bản ghi tiếp tục ghi nếu còn tín hiệu.");
});
try {
  const { roomInfo, roomId } = await live.connect();
  if (!stopping) {
    const info = roomInfo?.data ?? roomInfo ?? {};
    connected = true;
    room = {
      roomId,
      displayName: info.owner?.nickname,
      viewerCount: info.user_count,
      totalLikeCount: info.like_count,
    };
    log("connected", room);
    // The manager keeps the room as LIVE while recording and after a stop.
    process.send?.({ connected: true });
    timer = setInterval(() => log("sample"), 5000);
    if (previewMinutes) watchPreviews({
      dir, info, minutes: previewMinutes, started, signal: images.signal,
      stream: selectSource(info.stream_url ?? {}, "hd"),
      refresh: () => live.fetchRoomInfo(roomId),
    });
    roomImages(dir, info, quality, images.signal, name, previewMinutes > 0).catch(() => {
      console.warn("Không lưu được ảnh phiên LIVE.");
    });
    if (!dataOnly) startCapture(info);
  }
} catch (err) {
  console.error("Không kết nối được LIVE hoặc không lấy được nguồn ghi.", err.name);
  await finish("startupError", true);
}

function startCapture(info) {
  let url = selectSource(info.stream_url ?? {}, quality);
  const format = {
    best: "best",
    hd: "best[width<=720]/best[height<=720]/worst",
    sd: "best[width<=480]/best[height<=480]/worst",
    low: "worst",
    audio: "bestaudio/worst",
  }[quality];
  if (!url)
    url = execFileSync(
      "yt-dlp",
      ["-g", "-f", format, "https://www.tiktok.com/@" + name + "/live"],
      {
        encoding: "utf8",
        timeout: 30000,
        stdio: ["ignore", "pipe", "ignore"],
      },
    ).trim();
  if (process.argv.includes("--adaptive") && !audioOnly && quality !== "low") {
    const sources = adaptiveSources(info.stream_url ?? {}, quality);
    if (sources.length > 1) adaptive = new AdaptiveQuality(sources);
  }
  capture(url);
}

// Each resolution gets its own MKV and HLS playlist. The library groups them
// by roomId, while the interaction connection stays open across switches.
function rotate(reason) {
  const previous = dir;
  const next = mkdtempSync(join(dirname(dir), name + "-" +
    new Date().toISOString().replaceAll(":", "-") + "-"));
  part.writing = false;
  clearInterval(mediaTimer);
  log("stop", { reason });
  const media = mediaTask ?? (statSync(output, { throwIfNoEntry: false })?.size
    ? startMedia() : Promise.resolve());
  const task = media.then(() => analyze(previous)).then(() => pack(previous))
    .catch(() => console.warn("Không tổng kết được đoạn ghi trước."))
    .finally(() => saving.delete(task));
  saving.add(task);
  dir = next;
  output = join(dir, "video.mkv");
  part = { writing: true };
  mediaTask = undefined;
  log = journal(dir, quality);
  log("connected", { roomId: room.roomId, displayName: room.displayName });
  process.send?.({ part: basename(dir) });
  capture();
}

function capture(url) {
  if (adaptive) url = adaptive.begin(performance.now());
  log(audioOnly ? "audioStart" : "videoStart");
  child = spawn(
    "ffmpeg",
    [
      "-nostdin",
      "-loglevel",
      "error",
      ...(adaptive ? ["-progress", "pipe:3"] : []),
      "-rw_timeout",
      "30000000",
      "-user_agent",
      "Mozilla/5.0",
      "-referer",
      "https://www.tiktok.com/",
      "-i",
      url,
      ...(audioOnly
        ? ["-map", "0:a:0", "-c:a", "copy", "-movflags", "+frag_keyframe+empty_moov", "-frag_duration", "2000000"]
        : ["-map", "0:v:0", "-map", "0:a?", "-c", "copy"]),
      output,
      ...firstFrameArgs(dir, interval),
    ],
    { stdio: adaptive ? ["ignore", "ignore", "ignore", "pipe"] : "ignore" },
  );
  child.on("error", () => finish("Không khởi chạy được ffmpeg", true));
  let change, force;
  if (adaptive) {
    const progress = createInterface({ input: child.stdio[3] });
    progress.on("line", line => {
      if (line.startsWith("out_time_us="))
        adaptive.progress(Number(line.slice(12)) / 1000, performance.now());
    });
    watchdog = setInterval(() => {
      change = adaptive.check(performance.now());
      if (!change) return;
      clearInterval(watchdog);
      child.kill("SIGINT");
      force = setTimeout(() => child.kill("SIGKILL"), 3000);
    }, 1000);
  }
  child.on("close", (code) => {
    clearTimeout(force);
    clearInterval(watchdog);
    if (stopping) return;
    if (code !== 0) process.send?.({ system: { type: "ffmpegExit", data: { code } } });
    if (!adaptive) return finish("ffmpeg exit " + code, code !== 0);
    change ??= adaptive.retry();
    process.send?.({ system: { type: "qualityChange", data: { change } } });
    if (change === "exhausted") return finish("adaptiveFailed", true);
    restart = setTimeout(() => {
      try {
        rotate(change);
      } catch {
        finish("adaptiveFailed", true);
      }
    }, change === "reconnect" ? 3000 : 0);
  });
  if (audioOnly) return;
  mediaTimer = setInterval(() => {
    if (statSync(output, { throwIfNoEntry: false })?.size > 65536) {
      clearInterval(mediaTimer);
      mediaTask = startMedia();
    }
  }, 1000);
}
