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
  for (const file of ["accounts.js", "participants.js", "paths.js"])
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
