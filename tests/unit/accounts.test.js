import test from "node:test";
import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("Cache chủ kênh dùng chung cho web và phiên ghi, hết hạn sau 7 ngày", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "lr-accounts-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const src = join(dir, "src");
  await mkdir(src);
  await mkdir(join(src, "db/migrations/state"), { recursive: true });
  for (const file of ["accounts.js", "participants.js", "paths.js", "shared-state.js", "node.js", "system-events.js",
    "db/state.js", "db/sqlite.js", "db/migrations/state/001-init.sql"])
    await copyFile(new URL("../../src/" + file, import.meta.url), join(src, file));
  await writeFile(join(src, "probe.js"), `
    export let requests = 0;
    export async function accountProfile(user) {
      requests++;
      if (requests === 2) throw Error("offline");
      return { nickname: user + requests, avatarThumb: "https://example.org/" + requests };
    }
  `);
  await writeFile(join(src, "image.js"), `
    import { writeFile } from "node:fs/promises";
    import { join } from "node:path";
    export let downloads = 0;
    export async function saveImage(dir, file, [url]) {
      downloads++;
      await writeFile(join(dir, file), url);
      return true;
    }
  `);
  const api = await import(join(src, "probe.js"));
  const images = await import(join(src, "image.js"));
  const modulePath = join(src, "accounts.js");
  const { account, avatarFile, sessionAvatar } = await import(modulePath);
  const before = Date.now();
  const [first, second] = await Promise.all([account("May"), account("may")]);
  assert.deepEqual(first, second);
  assert.equal(first.displayName, "may1");
  assert.ok(first.expiresAt >= before + 7 * 86400000);
  assert.ok(first.expiresAt <= Date.now() + 7 * 86400000);
  const restarted = await import(modulePath + "?restart");
  assert.deepEqual(await restarted.account("MAY"), first);
  const session = join(dir, "session");
  await sessionAvatar(session, "May", { nickname: "Mây", avatarThumb: "https://example.org/live" });
  const photo = join(session, "avatar.jpg");
  assert.equal(await readFile(photo, "utf8"), "https://example.org/1");
  assert.equal((await account("may")).displayName, "Mây");
  assert.equal(api.requests, 1);
  assert.equal(images.downloads, 1);

  const metadata = join(dir, ".recorder/accounts/@may/profile.json");
  const expire = async () => {
    const data = JSON.parse(await readFile(metadata, "utf8"));
    await writeFile(metadata, JSON.stringify({ ...data, expiresAt: 0 }));
  };
  await utimes(avatarFile("may"), 1, 1);
  await expire();
  const stale = await account("may");
  assert.equal(stale.displayName, "Mây");
  assert.ok(stale.avatar);
  assert.deepEqual(await restarted.account("may"), stale);
  assert.equal(api.requests, 2);
  await expire();
  const fresh = await account("may");
  assert.equal(fresh.displayName, "may3");
  assert.equal(images.downloads, 2);
  assert.equal(await readFile(avatarFile("may"), "utf8"), "https://example.org/3");
  assert.equal(await readFile(photo, "utf8"), "https://example.org/1");
});

test("Dùng tên và avatar máy khác vừa lấy, không hỏi lại TikTok", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "lr-accounts-shared-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const src = join(dir, "src");
  await mkdir(join(src, "db/migrations/state"), { recursive: true });
  for (const file of ["accounts.js", "participants.js", "paths.js", "shared-state.js", "node.js", "system-events.js",
    "db/state.js", "db/sqlite.js", "db/migrations/state/001-init.sql"])
    await copyFile(new URL("../../src/" + file, import.meta.url), join(src, file));
  await writeFile(join(src, "probe.js"), `export let requests = 0;
    export async function accountProfile() { requests++; return { nickname: "từ TikTok" }; }`);
  await writeFile(join(src, "image.js"), `export async function saveImage() { return false; }`);
  const { createHash } = await import("node:crypto");
  const photo = Buffer.from("jpeg của máy khác");
  const sha = createHash("sha256").update(photo).digest("hex");
  await mkdir(join(dir, ".recorder/blobs"), { recursive: true });
  await writeFile(join(dir, ".recorder/blobs", sha), photo);
  // The row as it arrives from the primary.
  const { openState } = await import(join(src, "db/state.js"));
  const db = openState(join(dir, ".recorder/state.sqlite"));
  db.run("INSERT INTO meta (key, value) VALUES ('legacy_imported', '1')");
  db.run("INSERT INTO accounts (name, display_name, avatar_sha, fetched_at, rev) VALUES ('shop', 'Tên chung', ?, ?, 3)", sha, Date.now() - 1000);
  db.close();
  const api = await import(join(src, "probe.js"));
  const { account, avatarFile } = await import(join(src, "accounts.js"));
  const result = await account("Shop");
  assert.equal(result.displayName, "Tên chung");
  assert.ok(result.avatar);
  assert.equal(await readFile(avatarFile("shop"), "utf8"), "jpeg của máy khác");
  assert.equal(api.requests, 0);
});
