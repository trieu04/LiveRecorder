import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

// Keep one-off images separate from the timestamped timeline.
const run = promisify(execFile);
export async function saveImage(out, filename, sources, signal) {
  for (const source of sources) {
    if (!source || signal?.aborted) continue;
    await mkdir(out, { recursive: true });
    try {
      await run("ffmpeg", [
        "-nostdin", "-v", "error", "-y",
        "-protocol_whitelist", "http,https,tcp,tls,crypto",
        "-user_agent", "Mozilla/5.0", "-referer", "https://www.tiktok.com/",
        "-i", source, "-map", "0:v:0", "-frames:v", "1", "-threads:v", "1",
        "-q:v", "3", "-update", "1", "-atomic_writing", "1", join(out, filename),
      ], { signal, timeout: 12000, killSignal: "SIGKILL" });
      if (existsSync(join(out, filename))) return true;
    } catch {
      // If the live stream has no video, try the room cover.
    }
  }
}
