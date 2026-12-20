import { fileURLToPath } from "node:url";
import { dataPath } from "../paths.js";
import { Database } from "./sqlite.js";

const migrations = fileURLToPath(new URL("./migrations/state/", import.meta.url));

export function openState(file = dataPath("state.sqlite")) {
  return new Database(file, { migrations });
}

// Shared tables, their key columns and the outbox entity that edits them.
export const tables = {
  nodes: { key: ["id"], entity: "node" },
  channels: { key: ["name"], entity: "channel" },
  channel_tags: { key: ["name", "tag"], entity: "tag" },
  channel_settings: { key: ["name"], entity: "setting" },
  plans: { key: ["name"], entity: "plan" },
  accounts: { key: ["name"], entity: "account" },
  settings: { key: ["key"], entity: "option" },
};
const columns = {
  nodes: ["id", "name", "role", "max_jobs", "max_video", "label", "color", "video_priority", "media_token", "last_seen", "revoked_at", "rev"],
  channels: ["name", "saved", "saved_at", "pinned", "pinned_at", "note", "rev"],
  channel_tags: ["name", "tag", "label", "added_at", "deleted", "rev"],
  channel_settings: ["name", "quality", "adaptive", "interval", "preview_minutes", "node", "rev"],
  plans: ["name", "home", "owner", "mode", "quality", "adaptive", "interval", "preview_minutes", "start", "end", "deleted", "rev"],
  accounts: ["name", "display_name", "avatar_sha", "fetched_at", "rev"],
  settings: ["key", "value", "rev"],
};
// Outbox key of a row: the channel name for every channel table.
const outboxKey = (table, row) => (table === "nodes" ? row.id : table === "settings" ? row.key : row.name);

export const maxTags = 12;
export const maxTagLength = 32;
export const namePattern = /^\w[\w.]{0,63}$/;
// Machine badges: 2-4 letters or digits and one of six fixed colors.
export const nodeColors = ["blue", "teal", "amber", "green", "purple", "coral"];
export function nodeLabel(value) {
  const label = String(value ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{2,4}$/.test(label)) throw Error("Nhãn máy gồm 2–4 chữ cái hoặc chữ số.");
  return label;
}
// Label and color as shown: stored values, else defaults by position.
export const nodeBadge = (row, index = 0) => ({
  label: row?.label || defaultLabel(row?.name),
  color: row?.color || nodeColors[index % nodeColors.length],
});
// Shown until a label is set: the first letters of the name.
export function defaultLabel(name) {
  const letters = String(name ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return (letters || "MAY").slice(0, 3).padEnd(2, "X");
}

export function getMeta(db, key) {
  return db.get("SELECT value FROM meta WHERE key = ?", key)?.value;
}

export function setMeta(db, key, value) {
  db.run("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    key, String(value));
}

export function currentRev(db) {
  return Number(getMeta(db, "rev") ?? 0);
}

// The primary (or a standalone machine) gives every operation one new rev. A
// secondary keeps the row's rev until the primary's version arrives.
function stamp(db, ctx, previous = 0) {
  if (!ctx.authority) return previous ?? 0;
  ctx.rev ??= bumpRev(db);
  return ctx.rev;
}

export function bumpRev(db) {
  const rev = currentRev(db) + 1;
  setMeta(db, "rev", rev);
  return rev;
}

function upsert(db, table, row) {
  const names = columns[table].filter((c) => c in row);
  const key = tables[table].key;
  const update = names.filter((c) => !key.includes(c)).map((c) => `"${c}" = excluded."${c}"`);
  db.run(
    `INSERT INTO ${table} (${names.map((c) => `"${c}"`).join(", ")}) VALUES (${names.map(() => "?").join(", ")})
     ON CONFLICT (${key.join(", ")}) DO ${update.length ? "UPDATE SET " + update.join(", ") : "NOTHING"}`,
    ...names.map((c) => row[c] ?? null),
  );
}

function rows(table, ...list) {
  return list.filter(Boolean).map((row) => ({ table, row }));
}

const bool = (value) => (value ? 1 : 0);
// A recording with a picture counts against max_video, others against max_jobs.
export const isVideo = (quality) => !["none", "audio"].includes(quality ?? "none");
function int(value, min, max, label) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw Error(label);
  return value;
}

function channelName(name) {
  if (typeof name !== "string" || !namePattern.test(name)) throw Error("Tên kênh không hợp lệ.");
  return name.toLowerCase();
}

export function tagLabel(value) {
  if (typeof value !== "string") throw Error("Nhãn không hợp lệ.");
  const label = value.replace(/\s+/g, " ").trim();
  if (!label) throw Error("Nhãn không hợp lệ.");
  if (label.length > maxTagLength) throw Error(`Mỗi nhãn tối đa ${maxTagLength} ký tự.`);
  return label;
}
export const tagKey = (label) => label.toLocaleLowerCase("vi");

// Each handler runs inside a transaction and returns the rows it wrote, or a
// rejection with the current rows so the sender can overwrite its copy.
const handlers = {
  channel: {
    set(db, name, p, ctx) {
      const current = db.get("SELECT * FROM channels WHERE name = ?", name);
      const next = current ? { ...current } : { name, saved: 0, pinned: 0, note: "" };
      const at = p.at ?? ctx.now;
      if (p.saved !== undefined) {
        if (p.saved && !next.saved) next.saved_at = at;
        next.saved = bool(p.saved);
      }
      if (p.pinned !== undefined) {
        if (p.pinned && !next.pinned) next.pinned_at = at;
        next.pinned = bool(p.pinned);
      }
      if (p.note !== undefined) {
        if (typeof p.note !== "string" || p.note.length > 2000) throw Error("Ghi chú không hợp lệ.");
        // Last writer wins; keep what it replaced so it can be restored.
        if (ctx.remote && "prevNote" in p && current?.note && p.prevNote !== current.note && p.note !== current.note)
          ctx.log?.("noteOverwritten", { channel: name, old: current.note, from: ctx.from });
        next.note = p.note;
      }
      next.rev = stamp(db, ctx, current?.rev);
      upsert(db, "channels", next);
      return { rows: rows("channels", next) };
    },
  },
  tag: {
    add(db, name, p, ctx) {
      const label = tagLabel(p.label);
      const tag = tagKey(label);
      const current = db.get("SELECT * FROM channel_tags WHERE name = ? AND tag = ?", name, tag);
      if (current && !current.deleted && current.label === label) return { rows: [] };
      if (!current || current.deleted) {
        const { count } = db.get("SELECT count(*) AS count FROM channel_tags WHERE name = ? AND deleted = 0", name);
        if (count >= maxTags) {
          ctx.log?.("tagLimit", { channel: name, label, from: ctx.from });
          return { rejected: `Mỗi kênh tối đa ${maxTags} nhãn.` };
        }
      }
      const next = {
        name, tag, label, deleted: 0,
        added_at: current && !current.deleted ? current.added_at : p.at ?? ctx.now,
        rev: stamp(db, ctx, current?.rev),
      };
      upsert(db, "channel_tags", next);
      return { rows: rows("channel_tags", next) };
    },
    remove(db, name, p, ctx) {
      const current = db.get("SELECT * FROM channel_tags WHERE name = ? AND tag = ?", name, tagKey(String(p.tag)));
      if (!current || current.deleted) return { rows: [] };
      const next = { ...current, deleted: 1, rev: stamp(db, ctx, current.rev) };
      upsert(db, "channel_tags", next);
      return { rows: rows("channel_tags", next) };
    },
  },
  setting: {
    set(db, name, p, ctx) {
      const current = db.get("SELECT rev FROM channel_settings WHERE name = ?", name);
      const next = {
        name,
        quality: String(p.quality),
        adaptive: bool(p.adaptive),
        interval: p.interval ?? null,
        preview_minutes: p.previewMinutes ?? null,
        rev: stamp(db, ctx, current?.rev),
      };
      // Older builds send no node: keep the machine already chosen.
      if ("node" in p) next.node = typeof p.node === "string" && p.node ? p.node : null;
      upsert(db, "channel_settings", next);
      return { rows: rows("channel_settings", next) };
    },
  },
  plan: {
    create(db, name, p, ctx) {
      const current = db.get("SELECT * FROM plans WHERE name = ?", name);
      if (current && !current.deleted)
        return { rejected: "Kênh đã có lịch trên máy khác.", rows: rows("plans", current) };
      let owner = p.owner ?? "";
      // The primary picks a machine when the sender left it open.
      if (!owner && ctx.authority) owner = ctx.choose?.(p) ?? ctx.self;
      const next = {
        name, owner, home: p.home || owner,
        mode: p.mode, quality: p.quality, adaptive: bool(p.adaptive),
        interval: p.interval ?? 0, preview_minutes: p.previewMinutes ?? null,
        // start/end are left from timed plans, which no longer exist.
        start: 0, end: 0, deleted: 0,
        rev: stamp(db, ctx, current?.rev),
      };
      if (next.mode !== "auto") throw Error("Lịch không hợp lệ.");
      upsert(db, "plans", next);
      return { rows: rows("plans", next) };
    },
    set(db, name, p, ctx) {
      const current = db.get("SELECT * FROM plans WHERE name = ?", name);
      if (!current || current.deleted) return { rejected: "Kênh không còn lịch.", rows: rows("plans", current) };
      if (ctx.remote && p.owner !== undefined && p.owner !== current.owner)
        return { rejected: "Lịch đã chuyển sang máy khác.", rows: rows("plans", current) };
      const next = { ...current };
      for (const [field, column] of [["quality", "quality"], ["interval", "interval"], ["previewMinutes", "preview_minutes"]])
        if (p[field] !== undefined) next[column] = p[field];
      if (p.adaptive !== undefined) next.adaptive = bool(p.adaptive);
      next.rev = stamp(db, ctx, current.rev);
      upsert(db, "plans", next);
      return { rows: rows("plans", next) };
    },
    delete(db, name, p, ctx) {
      const current = db.get("SELECT * FROM plans WHERE name = ?", name);
      if (!current || current.deleted) return { rows: rows("plans", current) };
      // A machine only removes the plan it saw; the primary's web always may.
      if (ctx.remote && p.owner !== undefined && p.owner !== current.owner)
        return { rejected: "Lịch đã chuyển sang máy khác.", rows: rows("plans", current) };
      const next = { ...current, deleted: 1, rev: stamp(db, ctx, current.rev) };
      upsert(db, "plans", next);
      return { rows: rows("plans", next) };
    },
    transfer(db, name, p, ctx) {
      const current = db.get("SELECT * FROM plans WHERE name = ?", name);
      if (!current || current.deleted) return { rejected: "Kênh không còn lịch.", rows: rows("plans", current) };
      if (p.from !== undefined && p.from !== current.owner)
        return { rejected: "Lịch đã chuyển sang máy khác.", rows: rows("plans", current) };
      const next = { ...current, owner: String(p.to), rev: stamp(db, ctx, current.rev) };
      // Moving by hand also moves the plan's home; automatic moves return later.
      if (p.home) next.home = next.owner;
      upsert(db, "plans", next);
      return { rows: rows("plans", next) };
    },
  },
  account: {
    set(db, name, p, ctx) {
      const current = db.get("SELECT * FROM accounts WHERE name = ?", name);
      if (current && (current.fetched_at ?? 0) >= (p.fetched_at ?? 0)) return { rows: [] };
      const next = {
        name,
        display_name: p.display_name ?? current?.display_name ?? null,
        avatar_sha: p.avatar_sha ?? current?.avatar_sha ?? null,
        fetched_at: p.fetched_at ?? ctx.now,
        rev: stamp(db, ctx, current?.rev),
      };
      upsert(db, "accounts", next);
      return { rows: rows("accounts", next) };
    },
  },
  node: {
    set(db, id, p, ctx) {
      const current = db.get("SELECT * FROM nodes WHERE id = ?", id);
      if (!current) return { rejected: "Không tìm thấy máy." };
      const next = { ...current };
      if (p.max_jobs !== undefined) next.max_jobs = int(p.max_jobs, 0, 100, "Số kênh dữ liệu tối đa phải từ 0 đến 100.");
      if (p.max_video !== undefined) next.max_video = int(p.max_video, 0, 100, "Số kênh hình tối đa phải từ 0 đến 100.");
      if (p.name !== undefined) next.name = String(p.name).trim().slice(0, 64) || current.name;
      if (p.video_priority !== undefined) next.video_priority = int(p.video_priority, 0, 9, "Thứ tự ưu tiên video phải từ 0 đến 9.");
      if (p.label !== undefined) next.label = p.label === null || p.label === "" ? null : nodeLabel(p.label);
      if (p.color !== undefined) {
        if (p.color !== null && p.color !== "" && !nodeColors.includes(p.color)) throw Error("Màu máy không hợp lệ.");
        next.color = p.color || null;
      }
      // Only the machine itself sets its media token.
      if (p.media_token !== undefined) {
        if (ctx.from !== id) throw Error("Chỉ máy đó đặt được media_token của nó.");
        if (typeof p.media_token !== "string" || !/^\S{20,200}$/.test(p.media_token)) throw Error("media_token không hợp lệ.");
        next.media_token = p.media_token;
      }
      next.rev = stamp(db, ctx, current.rev);
      upsert(db, "nodes", next);
      const { token_hash, media_token, ...shared } = next;
      return { rows: rows("nodes", shared) };
    },
  },
};

// ctx: { authority, self, from, remote, now, log(type, data), choose(plan) }
export function applyOp(db, { entity, key, op, payload = {} }, ctx) {
  const handler = handlers[entity]?.[op];
  if (!handler) return { rejected: "Thao tác không hợp lệ." };
  const name = entity === "node" ? String(key) : channelName(key);
  return db.transaction(() => handler(db, name, payload, { now: Date.now(), ...ctx }));
}

// Readers. Every shared row stays after deletion with deleted = 1.
export function savedChannels(db) {
  return db.all("SELECT name FROM channels WHERE saved = 1 ORDER BY saved_at, rowid").map((r) => r.name);
}

export function pinnedChannels(db) {
  return db.all("SELECT name FROM channels WHERE pinned = 1 ORDER BY pinned_at, rowid").map((r) => r.name);
}

export function channelNotes(db) {
  const notes = Object.create(null);
  for (const { name, note } of db.all("SELECT name, note FROM channels WHERE note != '' ORDER BY name"))
    notes[name] = { tags: [], note };
  for (const { name, label } of db.all("SELECT name, label FROM channel_tags WHERE deleted = 0 ORDER BY name, added_at, rowid"))
    (notes[name] ??= { tags: [], note: "" }).tags.push(label);
  return notes;
}

export function channelNote(db, name) {
  return {
    tags: db.all("SELECT label FROM channel_tags WHERE name = ? AND deleted = 0 ORDER BY added_at, rowid", name).map((r) => r.label),
    note: db.get("SELECT note FROM channels WHERE name = ?", name)?.note ?? "",
  };
}

// Same shape as recording-settings.json: interval only for video, previews only for none.
export function settingConfig(row) {
  const config = { quality: row.quality, adaptive: !!row.adaptive };
  if (row.interval != null) config.interval = row.interval;
  if (row.preview_minutes != null) config.previewMinutes = row.preview_minutes;
  if (row.node) config.node = row.node;
  return config;
}

export function channelSettings(db) {
  const channels = Object.create(null);
  for (const row of db.all("SELECT * FROM channel_settings ORDER BY name")) channels[row.name] = settingConfig(row);
  return channels;
}

export function planConfig(row, runtime) {
  return {
    name: row.name, mode: row.mode, quality: row.quality, adaptive: !!row.adaptive,
    interval: row.interval, previewMinutes: row.preview_minutes ?? undefined,
    home: row.home, owner: row.owner,
    ...(runtime?.last_check != null ? { lastCheck: runtime.last_check } : {}),
    ...(runtime?.disk != null ? { disk: runtime.disk } : {}),
    ...(runtime?.folder != null ? { folder: runtime.folder } : {}),
  };
}

export function plans(db, owner) {
  const list = owner === undefined
    ? db.all("SELECT * FROM plans WHERE deleted = 0 ORDER BY name")
    : db.all("SELECT * FROM plans WHERE deleted = 0 AND owner = ? ORDER BY name", owner);
  return list.map((row) => planConfig(row, db.get("SELECT * FROM plan_runtime WHERE name = ?", row.name)));
}

export function setRuntime(db, name, { status, lastCheck, disk, folder }) {
  db.run(`INSERT INTO plan_runtime (name, status, last_check, disk, folder) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (name) DO UPDATE SET status = coalesce(excluded.status, status),
      last_check = coalesce(excluded.last_check, last_check),
      disk = coalesce(excluded.disk, disk), folder = coalesce(excluded.folder, folder)`,
  name, status ?? null, lastCheck ?? null, disk ?? null, folder ?? null);
}

export function localSetting(db, key) {
  const value = db.get("SELECT value FROM local_settings WHERE key = ?", key)?.value;
  return value === undefined ? undefined : JSON.parse(value);
}

export function setLocalSetting(db, key, value) {
  db.run("INSERT INTO local_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    key, JSON.stringify(value));
}

// Primary: each machine's media token, for the web that reads its media.
export function mediaTokens(db) {
  return Object.fromEntries(db.all("SELECT id, media_token FROM nodes WHERE media_token IS NOT NULL AND revoked_at IS NULL")
    .map((r) => [r.id, r.media_token]));
}

export function nodes(db) {
  return db.all("SELECT id, name, role, max_jobs, max_video, label, color, video_priority, last_seen, revoked_at FROM nodes ORDER BY role != 'primary', name");
}

// Outbox (secondary).
export function enqueue(db, { op_id, entity, key, op, payload }) {
  db.run("INSERT INTO outbox (op_id, created_at, entity, key, op, payload) VALUES (?, ?, ?, ?, ?, ?)",
    op_id, Date.now(), entity, key, op, JSON.stringify(payload ?? {}));
}

export function outbox(db, limit = 100) {
  return db.all("SELECT * FROM outbox ORDER BY created_at, rowid LIMIT ?", limit)
    .map((row) => ({ ...row, payload: JSON.parse(row.payload) }));
}

export function outboxSize(db) {
  return db.get("SELECT count(*) AS n FROM outbox").n;
}

function pending(db) {
  return new Set(db.all("SELECT DISTINCT entity, key FROM outbox").map((r) => r.entity + "\n" + r.key.toLowerCase()));
}

// The primary's answer to one op: its rows replace the local copy.
export function confirm(db, opId, result) {
  db.transaction(() => {
    for (const { table, row } of result.rows ?? []) if (columns[table]) upsert(db, table, row);
    db.run("DELETE FROM outbox WHERE op_id = ?", opId);
  });
}

// Primary: rows changed after since, for one poll answer. A long backlog comes
// in pages; rows sharing the last rev always travel together.
export function changesSince(db, since, limit = 2000) {
  const names = Object.keys(tables);
  const union = names.map((t) => `SELECT rev FROM ${t} WHERE rev > ?`).join(" UNION ALL ");
  const bound = db.get(`SELECT rev FROM (${union}) ORDER BY rev LIMIT 1 OFFSET ?`, ...names.map(() => since), limit)?.rev;
  const latest = currentRev(db);
  const upTo = bound ?? latest;
  const changes = {};
  for (const table of names) {
    // Media tokens stay on the primary; its api hands them to the web.
    const list = db.all(`SELECT ${columns[table].filter((c) => c !== "media_token").map((c) => `"${c}"`).join(", ")} FROM ${table}
      WHERE rev > ? AND rev <= ? ORDER BY rev`, since, upTo);
    if (list.length) changes[table] = list;
  }
  return { rev: Math.max(since, upTo), changes, more: upTo < latest };
}

// Secondary: apply pulled rows, except keys with a change still waiting to be sent.
export function applyChanges(db, { rev, changes }) {
  return db.transaction(() => {
    const waiting = pending(db);
    let applied = 0;
    for (const [table, list] of Object.entries(changes ?? {})) {
      if (!columns[table]) continue;
      for (const row of list) {
        if (waiting.has(tables[table].entity + "\n" + String(outboxKey(table, row)).toLowerCase())) continue;
        upsert(db, table, row);
        applied++;
      }
    }
    setMeta(db, "synced_rev", rev);
    return applied;
  });
}

// Every shared row as operations, to send a former standalone's data to a new primary.
export function snapshotOps(db, self) {
  const ops = [];
  for (const row of db.all("SELECT * FROM channels ORDER BY rowid"))
    ops.push({ entity: "channel", key: row.name, op: "set", payload: { saved: !!row.saved, pinned: !!row.pinned, note: row.note, at: row.saved_at ?? row.pinned_at ?? undefined } });
  for (const row of db.all("SELECT * FROM channel_tags WHERE deleted = 0 ORDER BY added_at, rowid"))
    ops.push({ entity: "tag", key: row.name, op: "add", payload: { label: row.label, at: row.added_at } });
  for (const row of db.all("SELECT * FROM channel_settings"))
    ops.push({ entity: "setting", key: row.name, op: "set", payload: settingConfig(row) });
  for (const row of db.all("SELECT * FROM plans WHERE deleted = 0"))
    ops.push({ entity: "plan", key: row.name, op: "create", payload: { ...planConfig(row), home: self, owner: self } });
  for (const row of db.all("SELECT * FROM accounts"))
    ops.push({ entity: "account", key: row.name, op: "set", payload: { display_name: row.display_name, avatar_sha: row.avatar_sha, fetched_at: row.fetched_at } });
  return ops;
}
