import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, stat, writeFile, appendFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mediaFile, parseRange, startMediaGateway } from "../../src/media-gateway.js";
import { unixFetch } from "../../src/unix-fetch.js";
import { applyOp, changesSince, mediaTokens, openState } from "../../src/db/state.js";

const token = "t".repeat(32);
const folder = "alpha-2026-12-20T10-00-00.000Z-abc123";

async function gateway() {
  const root = await mkdtemp(join(tmpdir(), "lr-media-"));
  const dir = join(root, folder);
  await mkdir(join(dir, "media"), { recursive: true });
  await writeFile(join(dir, "events.jsonl"), '{"type":"connected"}\n');
  await writeFile(join(dir, "media", "play.m3u8"), "#EXTM3U\n");
  await writeFile(join(dir, "secret.txt"), "no");
  const socket = join(root, "media.sock");
  const server = await startMediaGateway({
    socket, token: () => token, node: { id: "fd", name: "fd" },
    jobs: () => [{ id: folder, name: "alpha", quality: "hd", started: 1, dir }],
    root: () => root,
    sessions: () => new Map([[folder, { dir }]]),
  });
  const get = (path, headers = {}) => unixFetch("unix:" + socket + ":" + path, {
    headers: { authorization: "Bearer " + token, ...headers },
  });
  return { root, dir, socket, server, get, close: async () => { server.close(); await rm(root, { recursive: true, force: true }); } };
}

test("cổng media cần media_token và chỉ cho đọc", async () => {
  const g = await gateway();
  try {
    assert.equal((await stat(g.socket)).mode & 0o777, 0o600);
    assert.equal((await unixFetch("unix:" + g.socket + ":/v1/status")).status, 401);
    assert.equal((await g.get("/v1/status", { authorization: "Bearer " + "x".repeat(32) })).status, 401);
    const status = await (await g.get("/v1/status")).json();
    assert.equal(status.version, "1");
    assert.deepEqual(status.jobs.map((j) => [j.id, j.hls, j.journal]), [[folder, true, 21]]);
    assert.ok(status.free > 0);
    const list = await (await g.get("/v1/files/" + folder)).json();
    assert.deepEqual(list.files.map((f) => f.name), ["events.jsonl", "media/play.m3u8"]);
    assert.equal((await g.get("/v1/files/" + folder + "/secret.txt")).status, 400);
    assert.equal((await g.get("/v1/files/..%2F..%2Fetc/events.jsonl")).status, 400);
    assert.equal((await g.get("/v1/files/" + folder + "/media%2F..%2Fsecret.txt")).status, 400);
    assert.equal(await (await g.get("/v1/files/" + folder + "/media/play.m3u8")).text(), "#EXTM3U\n");
  } finally {
    await g.close();
  }
});

test("đọc phần mới của events.jsonl bằng Range", async () => {
  const g = await gateway();
  try {
    const file = "/v1/files/" + folder + "/events.jsonl";
    const first = await g.get(file, { range: "bytes=0-" });
    assert.equal(first.status, 206);
    assert.equal(first.headers.get("content-range"), "bytes 0-20/21");
    await first.text();
    // Nothing new yet.
    assert.equal((await g.get(file, { range: "bytes=21-" })).status, 416);
    await appendFile(join(g.dir, "events.jsonl"), '{"type":"chat"}\n');
    const next = await g.get(file, { range: "bytes=21-" });
    assert.equal(await next.text(), '{"type":"chat"}\n');
  } finally {
    await g.close();
  }
});

test("Range và mẫu tên tệp", () => {
  assert.deepEqual(parseRange("bytes=10-", 100), { start: 10, end: 99 });
  assert.deepEqual(parseRange("bytes=10-19", 100), { start: 10, end: 19 });
  assert.deepEqual(parseRange("bytes=-10", 100), { start: 90, end: 99 });
  assert.deepEqual(parseRange("bytes=100-", 100), { unsatisfiable: true });
  assert.equal(parseRange("items=1-2", 100), null);
  for (const ok of ["video.mkv", "media/play12.ts", "media/frame-000001.jpg", "interactions.jsonl.zst"]) assert.ok(mediaFile.test(ok), ok);
  for (const bad of ["../video.mkv", "media/../video.mkv", "node.json", "media/x.ts"]) assert.ok(!mediaFile.test(bad), bad);
});

test("media_token chỉ máy đó đặt và không gửi xuống máy phụ", () => {
  const db = openState(":memory:");
  db.run("INSERT INTO nodes (id, name, role, rev) VALUES ('p', 'osv', 'primary', 0), ('s', 'fd', 'secondary', 0)");
  const ctx = (from) => ({ authority: true, self: "p", from, remote: from !== "p" });
  assert.throws(() => applyOp(db, { entity: "node", key: "s", op: "set", payload: { media_token: token } }, ctx("p")), /Chỉ máy đó/);
  const result = applyOp(db, { entity: "node", key: "s", op: "set", payload: { media_token: token } }, ctx("s"));
  assert.equal(result.rows[0].row.media_token, undefined);
  assert.deepEqual(mediaTokens(db), { s: token });
  assert.ok(changesSince(db, 0).changes.nodes.every((n) => !("media_token" in n)));
});
