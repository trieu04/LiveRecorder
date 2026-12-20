import { spawn } from "node:child_process";
import { avatarUrl, imageUrl } from "./participants.js";
import { saveImage } from "./image.js";
import { sessionAvatar } from "./accounts.js";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { open, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export function parseQuality(value = "best") {
  if (!["best", "hd", "sd", "low", "audio", "none"].includes(value))
    throw Error("Chất lượng ghi không hợp lệ");
  return value;
}

const tiers = ["FULL_HD1", "HD1", "SD1", "SD2"];
const rank = { best: 0, hd: 1, sd: 2, low: 3, audio: 3 };
const validUrl = (url) => /^https?:\/\//.test(url);

export function adaptiveSources(stream, quality) {
  const urls = stream.flv_pull_url ?? {};
  return [...new Set(tiers.slice(rank[quality]).map(key => urls[key]).filter(validUrl))];
}

export function selectSource(stream, quality) {
  const urls = stream.flv_pull_url ?? {};
  const start = rank[quality];
  // Prefer a lower tier before falling back to a higher one.
  const preferred = [...tiers.slice(start), ...tiers.slice(0, start).reverse()];
  return [
    ...preferred.map((key) => urls[key]),
    ...Object.values(urls),
    stream.hls_pull_url,
  ].find(validUrl);
}

export function parseInterval(value = "30") {
  if (!/^\d+$/.test(String(value)) || Number(value) > 3600)
    throw Error("Khoảng chụp từ 0 đến 3600 giây");
  return Number(value);
}

export async function roomImages(dir, info, quality, signal, username, previews = false) {
  const out = join(dir, "media");
  const tasks = [username
    ? sessionAvatar(out, username, info.owner ?? {}, signal)
    : saveImage(out, "avatar.jpg", [avatarUrl(info.owner ?? {})], signal)];
  if (quality === "none" && previews) {
    if (!imageUrl(info.square_cover_img))
      tasks.push(saveImage(out, "thumbnail.jpg", [imageUrl(info.cover)], signal));
  } else if (quality === "none" || quality === "audio") {
    tasks.push(saveImage(out, "thumbnail.jpg", [
      selectSource(info.stream_url ?? {}, "low"),
      imageUrl(info.cover),
    ], signal));
  }
  await Promise.all(tasks);
}

// Capture from the incoming stream before the MKV or HLS buffers fill.
export function firstFrameArgs(dir, interval) {
  if (!interval) return [];
  const out = join(dir, "media");
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "interval"), String(interval));
  return [
    "-map",
    "0:v:0",
    "-frames:v",
    "1",
    "-threads:v",
    "1",
    "-q:v",
    "3",
    "-f",
    "image2",
    "-update",
    "1",
    "-atomic_writing",
    "1",
    join(out, "frame-000000.jpg"),
  ];
}

// Follow the growing MKV without opening another connection to TikTok.
async function* follow(file, active) {
  const handle = await open(file, "r");
  try {
    let ended = false;
    for (;;) {
      const buffer = Buffer.allocUnsafe(256 * 1024);
      const { bytesRead } = await handle.read(buffer);
      if (bytesRead) {
        yield buffer.subarray(0, bytesRead);
        continue;
      }
      if (ended) return;
      ended = !(await active());
      if (!ended) await sleep(750);
    }
  } finally {
    await handle.close();
  }
}
// TikTok sometimes restarts or skips its clock in the middle of a LIVE, and the
// copied MKV keeps the jump. A JPEG encoder refuses a frame that is not later
// than the one before it, so the clock for previews keeps running forward: a
// step back, or a leap of more than a minute, continues one tick after the
// previous frame. st/ld keep the offset between frames.
const steadyClock =
  "st(1,PTS-STARTPTS+ld(0));" +
  "if(lte(ld(1),PREV_OUTPTS)+gt(ld(1)-PREV_OUTPTS,60/TB),st(0,ld(0)+PREV_OUTPTS+1-ld(1)));" +
  "PTS-STARTPTS+ld(0)";

function frameArgs(interval, first = 0) {
  return [
    "-map",
    "0:v:0",
    "-vf",
    // The last setpts numbers the chosen frames, so the encoder always gets a
    // later time even when two of them fall in the same frame period.
    `setpts='${steadyClock}',select='gte(t,(selected_n+${first})*${interval})',setpts=N*${interval}/TB`,
    "-fps_mode",
    "passthrough",
    "-threads:v",
    "1",
    "-q:v",
    "3",
    "-atomic_writing",
    "1",
    "-start_number",
    String(first),
    "frame-%06d.jpg",
  ];
}

// Feed the growing MKV to one ffmpeg run inside the media folder.
async function run(out, video, active, args) {
  const child = spawn("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", "-i", "pipe:0", ...args], {
    cwd: out,
    detached: true,
    stdio: ["pipe", "ignore", "inherit"],
  });
  const done = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) =>
      code === 0 ? resolve() : reject(Error("FFmpeg " + code)),
    );
  });
  try {
    await Promise.all([
      pipeline(Readable.from(follow(video, active)), child.stdin),
      done,
    ]);
  } catch (e) {
    child.kill();
    throw e;
  }
}

// Playback and previews run as two ffmpeg processes. A preview failure is
// only logged, so it never stops the HLS playlist; a playback failure rejects.
export async function prepare(dir, interval, active = () => false) {
  const video = join(dir, "video.mkv");
  const out = join(dir, "media");
  await mkdir(out, { recursive: true });
  await writeFile(join(out, "interval"), String(interval));
  const first = existsSync(join(out, "frame-000000.jpg")) ? 1 : 0;
  const playback = run(out, video, active, [
    "-map",
    "0:v:0",
    "-map",
    "0:a:0?",
    "-c",
    "copy",
    "-f",
    "hls",
    "-hls_time",
    "3",
    "-hls_playlist_type",
    "event",
    "-hls_flags",
    "temp_file",
    "play.m3u8",
  ]);
  const frames = interval
    ? run(out, video, active, frameArgs(interval, first)).catch((error) =>
        console.error("Lỗi tạo ảnh xem trước", error.message))
    : undefined;
  const [result] = await Promise.allSettled([playback, frames]);
  if (result.status === "rejected") throw result.reason;
}
