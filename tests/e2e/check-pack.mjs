// A finished session keeps interactions.jsonl.zst. Downloading the archive and
// restoring avatars of old journals must work the same as with the plain file.
// Usage: node tests/e2e/check-pack.mjs
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, readdirSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const home = await mkdtemp(join(tmpdir(), "lr-pack-"));
const port = 17453;
const url = `http://127.0.0.1:${port}`;
const start = Date.parse("2026-12-10T13:00:00Z");
const avatar = "https://example.org/avatar.jpg";
const user = { userId: "7000000000000000001", uniqueId: "fan.one", nickname: "Fan", avatarThumb: { urlList: [avatar] } };

// Old journals kept avatar URLs only in the interaction archive.
async function session(folder, minutesAgo) {
  const dir = join(home, "recordings", folder);
  await mkdir(dir, { recursive: true });
  const rows = [
    { ms: 0, type: "start", quality: "none" },
    { ms: 5, type: "connected", roomId: "11" },
    { ms: 1000, type: "chat", userId: user.userId, username: "fan.one", comment: "xin chào", sequence: 1 },
    { ms: 2000, type: "stop", reason: "streamEnd" },
  ].map((row) => JSON.stringify({ at: new Date(start + row.ms).toISOString(), ...row }));
  await writeFile(join(dir, "events.jsonl"), rows.join("\n") + "\n");
  await writeFile(join(dir, "summary.json"), "{}");
  const raw = JSON.stringify({ sequence: 1, type: "chat", data: { user, comment: "xin chào" } }) + "\n";
  await writeFile(join(dir, "interactions.jsonl"), raw);
  const when = new Date(Date.now() - minutesAgo * 60000);
  for (const file of ["events.jsonl", "interactions.jsonl"]) await utimes(join(dir, file), when, when);
  return { dir, raw };
}
const old = await session("host-2026-12-10T13-00-00.000Z-aaaaaa", 60);
const recent = await session("host-2026-12-10T14-00-00.000Z-bbbbbb", 1);

const env = { ...process.env, LIVE_RECORDER_HOME: home, PORT: String(port) };
const output = execFileSync(process.execPath, ["src/pack-interactions.js"], { env, encoding: "utf8" });
assert.match(output, /Đã nén 1 phiên/);
assert.match(output, /Bỏ qua 1 phiên đang ghi/);
assert.deepEqual(readdirSync(old.dir).filter((f) => f.startsWith("interactions")), ["interactions.jsonl.zst"]);
assert.ok(existsSync(join(recent.dir, "interactions.jsonl")));

const server = spawn(process.execPath, ["src/web.js"], { env, stdio: ["ignore", "pipe", "inherit"] });
try {
  await once(server.stdout, "data");
  for (const { dir, raw } of [old, recent]) {
    const id = dir.split("/").at(-1);
    const data = await (await fetch(url + "/data?id=" + id)).json();
    assert.ok(data.available.includes("interactions.jsonl"), id);
    assert.equal(data.rows.find((r) => r.type === "chat").profile?.avatarUrl, avatar, id);
    const download = await fetch(url + "/download?id=" + id + "&file=interactions.jsonl");
    assert.equal(download.status, 200);
    assert.match(download.headers.get("content-disposition"), /-interactions\.jsonl"$/);
    assert.equal(await download.text(), raw);
  }
  assert.equal(await readFile(join(recent.dir, "interactions.jsonl"), "utf8"), recent.raw);
  console.log("check-pack: ok");
} finally {
  server.kill();
  await rm(home, { recursive: true, force: true });
}
