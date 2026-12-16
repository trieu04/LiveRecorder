import { TikTokLiveConnection } from "tiktok-live-connector";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, statSync } from "node:fs";
import { join } from "node:path";
import { recordingRoot } from "./storage.js";
import { journal, analyze, types } from "./analysis.js";

import { roomImages, prepare, parseInterval, firstFrameArgs, parseQuality, selectSource } from "./media.js";
const arg = process.argv[2];
if (arg === "--analyze" && process.argv[3]) {
  console.log(await analyze(process.argv[3]));
  process.exit(0);
}
const quality = parseQuality(process.argv[4]);
const dataOnly = quality === "none";
const audioOnly = quality === "audio";
const interval = dataOnly || audioOnly ? 0 : parseInterval(process.argv[3]);
const name = arg?.match(
  /^(?:https:\/\/(?:www\.)?tiktok\.com\/)?@?([\w.]+)(?:\/live\/?(?:\?.*)?)?$/,
)?.[1];
if (!name) {
  console.error("pnpm start @username [interval] [best|hd|sd|low|audio|none] | pnpm start --analyze <folder>");
  process.exit(2);
}
const dir =
  process.env.LIVE_RECORDER_DIR ??
  mkdtempSync(
    join(
      recordingRoot(),
      name + "-" + new Date().toISOString().replaceAll(":", "-") + "-",
    ),
  );
console.log(dir);
const log = journal(dir, quality);
const live = new TikTokLiveConnection(name, { processInitialData: false });
const output = join(dir, audioOnly ? "audio.m4a" : "video.mkv");
const images = new AbortController();
let connected = false;
let mediaTask,
  mediaTimer,
  writing = true;
let child,
  timer,
  stopping = false,
  disconnected = false;
log("start");
async function finish(reason, failed = false) {
  if (stopping) return;
  stopping = true;
  images.abort();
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
  writing = false;
  clearInterval(mediaTimer);
  const missing = dataOnly
    ? !connected
    : !statSync(output, { throwIfNoEntry: false })?.size;
  log("stop", { reason });
  live.disconnect().catch(() => {});
  if (!missing && !dataOnly && !audioOnly) await (mediaTask ?? startMedia());
  console.log(reason, await analyze(dir));
  if (missing) console.error("Chưa ghi được phiên LIVE.");
  process.exit(failed || missing || disconnected ? 1 : 0);
}
function startMedia() {
  return prepare(dir, interval, () => writing).catch((err) => {
    console.error("Lỗi tạo bản phát hoặc ảnh", err.message);
    log("mediaError");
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
    log("connected", {
      roomId,
      displayName: info.owner?.nickname,
      viewerCount: info.user_count,
      totalLikeCount: info.like_count,
    });
    timer = setInterval(() => log("sample"), 5000);
    roomImages(dir, info, quality, images.signal, name).catch(() => {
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
  log(audioOnly ? "audioStart" : "videoStart");
  child = spawn(
    "ffmpeg",
    [
      "-nostdin",
      "-loglevel",
      "error",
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
    { stdio: "ignore" },
  );
  child.on("error", () => finish("Không khởi chạy được ffmpeg", true));
  child.on("close", (code) => finish("ffmpeg exit " + code, code !== 0));
  if (audioOnly) return;
  mediaTimer = setInterval(() => {
    if (statSync(output, { throwIfNoEntry: false })?.size > 65536) {
      clearInterval(mediaTimer);
      mediaTask = startMedia();
    }
  }, 1000);
}
