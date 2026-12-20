// The web on the Mac with data from osv: osv runs the recorder and the api
// (no page), fd runs only the recorder and holds its own tunnel to osv, the
// Mac runs only the web, with tunnels to osv's api and to each machine's media
// socket. ssh is a stand-in that forwards on this machine and can be cut per
// host, like a dropped connection.
// Usage: node tests/e2e/check-remote.mjs   (VERBOSE=1 prints every log line)
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Instance, codeRoot, until } from "./instance.mjs";
import { unixFetch } from "../../src/unix-fetch.js";

const root = await codeRoot();
const down = join(tmpdir(), "lr-remote-down-" + process.pid);
const ssh = { LIVE_RECORDER_SSH: fileURLToPath(new URL("../fixtures/fake-ssh.mjs", import.meta.url)), FAKE_SSH_DOWN: down };
const osv = new Instance(root, "osv", { port: 17480, env: { LIVE_RECORDER_SYNC_PORT: "0" } });
const fd = new Instance(root, "fd", { port: 17481, env: { ...ssh, LIVE_RECORDER_SYNC_PORT: "0" } });
const mac = new Instance(root, "mac", { port: 17482, env: { ...ssh, LIVE_RECORDER_FOLLOW_MS: "300" } });
const cut = (host) => writeFileSync(down + "." + host, "");
const restore = (host) => rmSync(down + "." + host, { force: true });
const step = (text) => console.log("· " + text);
const nodeId = async (instance) => JSON.parse(await instance.read(".recorder/node.json")).id;
const sessions = () => mac.get("/sessions");

// Server-sent events from /follow, collected as they come.
function follow(id) {
  const controller = new AbortController();
  const events = [];
  (async () => {
    const response = await fetch(mac.url + "/follow?id=" + id, { signal: controller.signal });
    const decoder = new TextDecoder();
    let buffer = "";
    for await (const chunk of response.body) {
      buffer += decoder.decode(chunk, { stream: true });
      let end;
      while ((end = buffer.indexOf("\n\n")) >= 0) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const event = /^event: (\w+)$/m.exec(block)?.[1];
        const data = /^data: (.*)$/m.exec(block)?.[1];
        if (event) events.push({ event, data: JSON.parse(data) });
      }
    }
  })().catch(() => {});
  return { events, close: () => controller.abort() };
}

try {
  await osv.init();
  await fd.init();
  await mac.init();

  step("osv mời fd, fd tham gia bằng ssh:// và tự giữ tunnel");
  const invite = await osv.command("src/node-admin.js", "invite", "fd", "--self", "osv");
  const token = invite.match(/node:join \S+ (\S+)/)[1];
  await fd.command("src/node-admin.js", "join", "ssh://osv" + join(osv.home, ".recorder/sync.sock"), token);
  await osv.start(["recorder", "api"]);
  await fd.start(["recorder"]);
  const osvId = await nodeId(osv);
  const fdId = await nodeId(fd);

  step("api trên osv: chỉ qua socket, không có trang, ETag cho câu trả lời không đổi");
  const apiSocket = join(osv.home, ".recorder/api.sock");
  const first = await unixFetch("unix:" + apiSocket + ":/sessions");
  assert.equal(first.status, 200);
  const etag = first.headers.get("etag");
  assert.ok(etag);
  await first.arrayBuffer();
  const again = await unixFetch("unix:" + apiSocket + ":/channel-notes", {});
  await again.arrayBuffer();
  const unchanged = await unixFetch("unix:" + apiSocket + ":/sessions", { headers: { "if-none-match": etag } });
  // /sessions changes with the clock (liveRound); a fixed answer must be 304.
  const notes = await unixFetch("unix:" + apiSocket + ":/system-events");
  const notesEtag = notes.headers.get("etag");
  await notes.arrayBuffer();
  await unchanged.arrayBuffer();
  const cached = await unixFetch("unix:" + apiSocket + ":/system-events", { headers: { "if-none-match": notesEtag } });
  assert.equal(cached.status, 304);
  assert.equal((await unixFetch("unix:" + apiSocket + ":/")).status, 404);
  assert.equal((await unixFetch("unix:" + apiSocket + ":/sessions", { headers: { origin: "http://evil.example" } })).status, 403);
  await until(async () => {
    const tokens = await (await unixFetch("unix:" + apiSocket + ":/media-tokens")).json();
    return tokens.nodes.length === 2 && tokens.nodes.every((n) => n.token && n.socket?.endsWith("media.sock"));
  }, { message: "media tokens and sockets not on the api" });

  step("Web trên Mac lấy dữ liệu từ osv qua tunnel api");
  await mac.command("src/node-admin.js", "web", "ssh://osv" + apiSocket, "--host", "fd=fd");
  await mac.start(["web"]);
  let s = await sessions();
  assert.equal(s.remote.online, true);
  assert.deepEqual(s.nodes.map((n) => n.id).sort(), [osvId, fdId].sort());
  const page = await fetch(mac.url + "/");
  assert.equal(page.status, 200);
  assert.match(await page.text(), /LiveRecorder/);
  await until(async () => (await mac.get("/remote")).media.filter((m) => m.state === "up").length === 2,
    { message: "media tunnels not up" });

  step("Ghi trên fd từ web Mac, bảng Đang LIVE có phiên với mã");
  await fd.live(["chan"]);
  const started = await mac.post(`/start?name=chan&when=now&quality=none&node=${fdId}`);
  assert.equal(started.node, fdId);
  let job;
  await until(async () => (job = (await mac.get("/live-now")).jobs.find((j) => j.name === "chan")), { message: "chan not in live-now" });
  assert.equal(job.node, fdId);

  step("Theo dõi LIVE: đọc thẳng từ fd, mất fd thì đọc bản ở osv, có lại thì về fd");
  const watch = follow(job.id);
  await until(() => watch.events.some((e) => e.event === "lines" && e.data.some((l) => l.includes("xin chào"))), { message: "no lines" });
  // The first lines came straight from fd. Before fd lists the new folder the
  // stream may say for a moment that it has nothing to read.
  const greeting = watch.events.findIndex((e) => e.event === "lines" && e.data.some((l) => l.includes("xin chào")));
  assert.deepEqual(watch.events.slice(0, greeting).findLast((e) => e.event === "source").data, { name: "fd", direct: true });
  cut("fd");
  await until(() => watch.events.some((e) => e.event === "source" && e.data.name === "osv"), { timeout: 30000, message: "no fallback to osv" });
  const before = watch.events.length;
  await until(() => watch.events.slice(before).some((e) => e.event === "lines"), { timeout: 30000, message: "no lines from osv" });
  restore("fd");
  await until(() => watch.events.at(-1)?.event !== "source" && watch.events.filter((e) => e.event === "source").at(-1).data.name === "fd",
    { timeout: 30000, message: "did not go back to fd" });
  watch.close();

  step("Ảnh và HLS từ máy đã ghi, ảnh giữ trên đĩa của Mac");
  const fdDir = join(fd.home, "recordings", job.id, "media");
  mkdirSync(fdDir, { recursive: true });
  writeFileSync(join(fdDir, "frame-000001.jpg"), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  writeFileSync(join(fdDir, "play.m3u8"), "#EXTM3U\n#EXT-X-ENDLIST\n");
  const frame = await fetch(mac.url + `/media/${job.id}/frame-000001.jpg`);
  assert.equal(frame.status, 200);
  assert.equal((await frame.arrayBuffer()).byteLength, 4);
  const hls = await fetch(mac.url + `/media/${job.id}/play.m3u8`);
  assert.match(await hls.text(), /EXTM3U/);

  step("Phiên trên fd phát được từ web Mac: /sessions, /data, /live.m3u8 và tệp gốc lấy từ fd");
  writeFileSync(join(fdDir, "play.m3u8"), "#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:2.000,\nplay0.ts\n");
  writeFileSync(join(fdDir, "play0.ts"), Buffer.alloc(188, 0x47));
  writeFileSync(join(fdDir, "interval"), "30");
  writeFileSync(join(fd.home, "recordings", job.id, "video.mkv"), Buffer.alloc(64, 1));
  let shown;
  await until(async () => (shown = (await sessions()).sessions.find((x) => x.id === job.id))?.playMs === 2000,
    { message: "playMs of the fd session not known on the Mac" });
  assert.equal(shown.video, true);
  assert.equal(shown.thumb, "frame-000001.jpg");
  assert.deepEqual((await sessions()).lives.find((x) => x.sources.some((y) => y.id === job.id)).videoIds, [job.id]);
  const data = await mac.get("/data?id=" + job.id);
  assert.equal(data.media.ready, true);
  assert.equal(data.media.interval, 30);
  assert.deepEqual(data.media.frames, ["frame-000001.jpg"]);
  assert.ok(data.available.includes("video.mkv"));
  const live = await (await fetch(mac.url + "/live.m3u8?id=" + job.id)).text();
  assert.match(live, new RegExp(`/media/${job.id}/play0\\.ts`));
  assert.doesNotMatch(live, /ENDLIST/, "a LIVE still recording has no end");
  const segment = await fetch(mac.url + `/media/${job.id}/play0.ts`);
  assert.equal((await segment.arrayBuffer()).byteLength, 188);
  const original = await fetch(mac.url + `/download?id=${job.id}&file=video.mkv`);
  assert.equal(original.status, 200);
  assert.match(original.headers.get("content-disposition"), /video\.mkv/);
  assert.equal((await original.arrayBuffer()).byteLength, 64);
  cut("fd");
  await until(async () => (await mac.get("/remote")).media.find((m) => m.id === fdId).state !== "up", { message: "fd tunnel still up" });
  assert.equal((await fetch(mac.url + `/media/${job.id}/frame-000001.jpg`)).status, 200, "frame not from the disk cache");
  restore("fd");
  await fd.live([]);
  await until(async () => !(await mac.get("/live-now")).jobs.length, { message: "chan did not end" });

  step("Sửa cài đặt riêng của fd từ web Mac");
  await mac.post(`/node-command?node=${fdId}`, {
    type: "setLocal", key: "defaults", value: { quality: "sd", adaptive: false, interval: "30", previewMinutes: 0, minutes: 77 },
  });
  await until(async () => (await sessions()).nodes.find((n) => n.id === fdId)?.local?.defaults?.minutes === 77,
    { message: "fd defaults not changed" });
  await mac.post(`/nodes?id=${fdId}&videoPriority=1`);
  await mac.post(`/nodes?id=${osvId}&videoPriority=2`);
  await until(async () => (await sessions()).nodes.find((n) => n.id === osvId)?.videoPriority === 2, { message: "priority not saved" });

  step("Mất osv: Mac chỉ xem dữ liệu đã lưu, không sửa được; có lại thì như cũ");
  cut("osv");
  await until(async () => (await sessions()).remote.online === false, { timeout: 30000, message: "still online" });
  s = await sessions();
  assert.equal(s.online, false);
  assert.ok(s.remote.cachedAt);
  await assert.rejects(mac.post("/start?name=chan&when=now&quality=none"), /Mất kết nối máy chính/);
  restore("osv");
  await until(async () => (await sessions()).remote.online === true, { timeout: 30000, message: "not back online" });

  console.log("check-remote: ok");
} catch (error) {
  for (const line of [...osv.logs, ...fd.logs, ...mac.logs].slice(-60)) console.log(line);
  throw error;
} finally {
  for (const host of ["fd", "osv"]) restore(host);
  await mac.cleanup();
  await fd.cleanup();
  await osv.cleanup();
  await rm(root, { recursive: true, force: true });
}
