// Two local FLV sources simulate a dropped stream and a healthy fallback.
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { execFileSync, fork } from "node:child_process";
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { connectionInfo, playlist } from "../../src/cuts.js";

const root = await mkdtemp(join(tmpdir(), "lr-adaptive-"));
const requests = [];
const server = createServer();
let child;
try {
  await cp("src", join(root, "src"), { recursive: true });
  await cp("package.json", join(root, "package.json"));
  await symlink(join(process.cwd(), "node_modules"), join(root, "node_modules"));
  const makeVideo = size => execFileSync("ffmpeg", [
    "-v", "error", "-f", "lavfi", "-i", `testsrc2=size=${size}:rate=15`,
    "-t", "6", "-c:v", "libx264", "-g", "15", "-f", "flv", "pipe:1",
  ]);
  const full = makeVideo("640x360");
  const hd = makeVideo("320x180");
  server.on("request", (req, res) => {
    requests.push(req.url);
    res.writeHead(200, { "Content-Type": "video/x-flv" });
    if (req.url === "/full") res.end(full);
    else {
      res.write(hd);
      setTimeout(() => { child.kill("SIGINT"); res.end(); }, 1000);
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const file = join(root, "src/record.js");
  await writeFile(file, (await readFile(file, "utf8")).replace(
    'import { TikTokLiveConnection } from "tiktok-live-connector";',
    `import { EventEmitter } from "node:events";
    class TikTokLiveConnection extends EventEmitter {
      async disconnect() {}
      async connect() {
        return { roomId: "12345", roomInfo: { stream_url: { flv_pull_url:
          { FULL_HD1: "${base}/full", HD1: "${base}/hd" } } } };
      }
    }`,
  ));
  const first = await mkdtemp(join(root, "sample-"));
  child = fork(file, ["sample", "0", "best", "--adaptive"], {
    cwd: root, env: { ...process.env, LIVE_RECORDER_DIR: first }, timeout: 20000,
  });
  const parts = [first];
  child.on("message", ({ part }) => part && parts.push(join(root, part)));
  assert.equal((await once(child, "exit"))[0], 0);
  assert.deepEqual(requests, ["/full", "/hd"]);
  assert.equal(parts.length, 2);
  for (const [index, dir] of parts.entries()) {
    const width = execFileSync("ffprobe", [
      "-v", "error", "-show_entries", "stream=width", "-of", "csv=p=0",
      join(dir, "video.mkv"),
    ]).toString().trim();
    assert.equal(width, index ? "320" : "640");
    assert.equal((await connectionInfo(dir)).roomId, "12345");
    assert.ok((await playlist(dir, "sample")).ms > 0);
  }
  console.log("Adaptive capture passed");
} finally {
  server.close();
  server.closeAllConnections();
  await rm(root, { recursive: true, force: true });
}
