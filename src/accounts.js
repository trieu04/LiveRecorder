import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { saveImage } from "./image.js";
import { avatarUrl } from "./participants.js";
import { dataPath } from "./paths.js";
import { change, stateDb } from "./shared-state.js";

const week = 7 * 24 * 60 * 60 * 1000;
const retry = 15 * 60 * 1000;
const root = dataPath("accounts");
const pending = new Map();

function directory(user) {
  if (!/^[\w.]+$/.test(user)) throw Error("Tên kênh không hợp lệ");
  return join(root, "@" + user.toLowerCase());
}

export function avatarFile(user) {
  return join(directory(user), "avatar.jpg");
}

const blobFile = (sha) => dataPath("blobs", sha);

// Another machine may have looked the account up recently; its answer is in
// state.accounts with the photo stored by hash. Using it saves a request.
function sharedAccount(user) {
  try {
    return stateDb().get("SELECT * FROM accounts WHERE name = ?", user);
  } catch {
    return null;
  }
}

async function publish(user, displayName, photo, fetchedAt) {
  try {
    let sha;
    if (photo) {
      const data = await readFile(photo);
      sha = createHash("sha256").update(data).digest("hex");
      if (!existsSync(blobFile(sha))) {
        await mkdir(dataPath("blobs"), { recursive: true, mode: 0o700 });
        const temp = blobFile(sha) + "." + randomUUID();
        await writeFile(temp, data, { mode: 0o600 });
        await rename(temp, blobFile(sha));
      }
    }
    change("account", user, "set", { display_name: displayName ?? null, avatar_sha: sha ?? null, fetched_at: fetchedAt });
  } catch {
    // Sharing is a convenience; the local cache already has the answer.
  }
}

async function lookup(user) {
  const { accountProfile } = await import("./probe.js");
  return accountProfile(user);
}

// A LIVE connection already includes the owner. Only web lookups need the API.
async function resolveProfile(user, owner, signal) {
  const dir = directory(user);
  const file = join(dir, "profile.json");
  const photo = avatarFile(user);
  const cached = await readFile(file, "utf8").then(JSON.parse).catch(() => null);
  let version = (await stat(photo).catch(() => null))?.mtimeMs;
  const now = Date.now();
  let { displayName, updatedAt, expiresAt = 0 } = cached ?? {};
  const freshPhoto = version && version + week > now;
  const shared = !owner && sharedAccount(user);
  if (shared && shared.fetched_at > (updatedAt ?? 0) && shared.fetched_at + week > now &&
      (expiresAt <= now || (cached?.hasAvatar && !version))) {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    if (shared.avatar_sha && existsSync(blobFile(shared.avatar_sha))) {
      const temp = join(dir, randomUUID() + ".jpg");
      await copyFile(blobFile(shared.avatar_sha), temp);
      await rename(temp, photo);
      version = (await stat(photo)).mtimeMs;
    }
    displayName = shared.display_name ?? displayName;
    updatedAt = shared.fetched_at;
    expiresAt = shared.fetched_at + week;
    const path = join(dir, randomUUID() + ".json");
    await writeFile(path, JSON.stringify({ displayName, updatedAt, expiresAt, hasAvatar: !!version }), { mode: 0o600 });
    await rename(path, file);
  } else if (owner || expiresAt <= now || (cached?.hasAvatar && !version)) {
    const profile = owner ?? await lookup(user).catch(() => null);
    const name = profile?.nickname?.trim();
    const url = avatarUrl(profile ?? {});
    if (name) {
      displayName = name;
      updatedAt = now;
    }
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const temp = randomUUID();
    if (!freshPhoto && url) {
      // Publish only a complete JPEG, even when web and recorder run together.
      const filename = temp + ".jpg";
      const path = join(dir, filename);
      try {
        if (await saveImage(dir, filename, [url], signal)) {
          await rename(path, photo);
          version = (await stat(photo)).mtimeMs;
        }
      } finally {
        await rm(path + ".tmp", { force: true });
      }
    }
    if (signal?.aborted) return {};
    // Seeing a fresh name in a new room must not extend the photo's lifetime.
    const photoExpiry = version ? version + week : 0;
    if (!name || (url && photoExpiry <= now)) expiresAt = now + retry;
    else if (photoExpiry > now) expiresAt = Math.min(now + week, photoExpiry);
    else expiresAt = now + week;
    const path = join(dir, temp + ".json");
    await writeFile(path, JSON.stringify({ displayName, updatedAt, expiresAt, hasAvatar: !!version }), { mode: 0o600 });
    await rename(path, file);
    if (name) await publish(user, displayName, version ? photo : null, now);
  }
  return {
    displayName, updatedAt, expiresAt,
    avatar: version ? "/account/avatar?user=" + user + "&v=" + version : undefined,
  };
}

export function account(user) {
  const key = user.toLowerCase();
  if (!pending.has(key))
    pending.set(key, resolveProfile(key).finally(() => pending.delete(key)));
  return pending.get(key);
}

export async function sessionAvatar(out, username, owner, signal) {
  try {
    const { avatar } = await resolveProfile(username, owner, signal);
    if (!avatar || signal?.aborted) return;
    await mkdir(out, { recursive: true });
    await copyFile(avatarFile(username), join(out, "avatar.jpg"));
  } catch {
    // A read-only cache must not prevent saving the recording's own photo.
    await saveImage(out, "avatar.jpg", [avatarUrl(owner)], signal);
  }
}
