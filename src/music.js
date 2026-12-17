import { execFile } from "node:child_process";
import { mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const helper = fileURLToPath(new URL("../.build/identify", import.meta.url));
export const seconds = 12;

export function parseStart(value) {
  if (!/^\d{1,9}$/.test(value) || Number(value) % seconds) return null;
  return Number(value);
}

async function identify(wav) {
  // ShazamKit exists only on macOS; Linux machines leave music to the Mac.
  if (process.platform !== "darwin") throw Error("Tìm nhạc chỉ chạy trên macOS (ShazamKit).");
  try {
    const { stdout } = await run(helper, [wav], { timeout: 25000 });
    return JSON.parse(stdout);
  } catch (error) {
    if (error.code === "ENOENT")
      throw Error("Cần chạy pnpm run build:shazam trên macOS trước khi tìm nhạc.");
    if (/ShazamKit App Service|AMSStatusCode=401/.test(error.stderr))
      throw Error("Apple từ chối truy cập. Hãy bật ShazamKit cho App ID và ký lại công cụ theo README.");
    throw Error("Không thể truy vấn ShazamKit. Kiểm tra kết nối mạng và thử lại.");
  }
}

export async function musicData(dir) {
  const { size, mtimeMs } = await stat(join(dir, "video.mkv"));
  const source = [size, mtimeMs, seconds].join("/");
  const saved = await readFile(join(dir, "music.json"), "utf8")
    .then(JSON.parse).catch(() => null);
  return { source, seconds, tracks: saved?.source === source ? saved.tracks : {} };
}

export async function findMusic(dir, start, match = identify) {
  const data = await musicData(dir);
  if (Object.hasOwn(data.tracks, start)) return data.tracks[start];
  const temp = await mkdtemp(join(tmpdir(), "liverecorder-"));
  try {
    const wav = join(temp, "sample.wav");
    try {
      await run("ffmpeg", [
        "-nostdin", "-loglevel", "error", "-ss", String(start),
        "-i", join(dir, "video.mkv"), "-t", String(seconds),
        "-map", "0:a:0", "-ac", "1", "-ar", "44100", "-c:a", "pcm_s16le", wav,
      ], { timeout: 30000 });
    } catch {
      throw Error("FFmpeg không đọc được âm thanh của video.");
    }
    const bytes = (await stat(wav)).size;
    if (bytes < 100) throw Error("Đoạn này không có âm thanh.");
    const track = bytes < 88200 ? null : await match(wav);
    data.tracks[start] = track;
    const file = join(dir, "music.json");
    await writeFile(file + ".tmp", JSON.stringify(data), { mode: 0o600 });
    await rename(file + ".tmp", file);
    return track;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
