import { closeSync, existsSync, openSync, readSync, statSync } from "node:fs";
import { open, readFile, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setImmediate as yieldLoop } from "node:timers/promises";
import { giftEvents } from "../../public/gifts.js";
import { types, viewerAverage } from "../analysis.js";
import { personKey } from "../participants.js";
import { dataPath } from "../paths.js";
import { Database } from "./sqlite.js";

const migrations = fileURLToPath(new URL("./migrations/events/", import.meta.url));
// Rows that feed stats.csv. roomUser and sample carry nothing else.
const sampleTypes = new Set(["connected", "roomUser", "like", "disconnected", "sample"]);
const sampleOnly = new Set(["roomUser", "sample"]);
const interactionTypes = new Set(types);
const batchLines = 500;
const chunkBytes = 1 << 20;
// Columns of events, or fields that live in users. Everything else goes to extra.
const known = new Set([
  "ms", "at", "type", "viewers", "hearts", "quality", "connected", "likes",
  "userId", "username", "nickname", "profile", "messageId", "sourceAt", "roomId",
  "sequence", "giftId", "gift", "diamondsPerGift", "repeatCount", "repeatEnd",
  "comboCount", "groupId", "recipientId", "comment", "totalUser", "popularity",
]);
// Profile fields that do not depend on the channel.
const userFields = ["followers", "following", "giftLevel", "verified", "bio"];

// unicode61 strips accents but keeps đ, so "dep" would miss "đẹp".
export function searchText(value) {
  return value.replace(/[đĐ]/g, (c) => (c === "đ" ? "d" : "D"));
}

export function openEvents(file = dataPath("events.sqlite")) {
  return new Database(file, { migrations });
}

export function channelOf(folder) {
  return folder.replace(/-\d{4}-\d\d-\d\dT[\d.-]+Z-\w{6}$/, "").toLowerCase();
}

// 64-bit IDs stay strings; counts become safe integers or null.
function int(value) {
  if (typeof value === "boolean") return value ? 1 : 0;
  const n = typeof value === "string" && /^-?\d+$/.test(value) ? Number(value) : value;
  return Number.isSafeInteger(n) ? n : null;
}
function text(value) {
  return value == null || value === "" ? null : String(value);
}
function time(value) {
  const n = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(n) ? n : null;
}
function json(object) {
  const entries = Object.entries(object).filter(([, v]) => v != null);
  return entries.length ? JSON.stringify(Object.fromEntries(entries)) : null;
}

const upsertUser = `
  INSERT INTO users (key, tiktok_id, sec_uid, username, nickname, avatar_url, profile, first_at, last_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (key) DO UPDATE SET
    tiktok_id  = CASE WHEN excluded.last_at >= users.last_at THEN coalesce(excluded.tiktok_id, users.tiktok_id) ELSE coalesce(users.tiktok_id, excluded.tiktok_id) END,
    sec_uid    = CASE WHEN excluded.last_at >= users.last_at THEN coalesce(excluded.sec_uid, users.sec_uid) ELSE coalesce(users.sec_uid, excluded.sec_uid) END,
    username   = CASE WHEN excluded.last_at >= users.last_at THEN coalesce(excluded.username, users.username) ELSE coalesce(users.username, excluded.username) END,
    nickname   = CASE WHEN excluded.last_at >= users.last_at THEN coalesce(excluded.nickname, users.nickname) ELSE coalesce(users.nickname, excluded.nickname) END,
    avatar_url = CASE WHEN excluded.last_at >= users.last_at THEN coalesce(excluded.avatar_url, users.avatar_url) ELSE coalesce(users.avatar_url, excluded.avatar_url) END,
    profile    = CASE WHEN excluded.last_at >= users.last_at THEN coalesce(excluded.profile, users.profile) ELSE coalesce(users.profile, excluded.profile) END,
    first_at   = min(users.first_at, excluded.first_at),
    last_at    = max(users.last_at, excluded.last_at)
  RETURNING id`;
const insertEvent = `
  INSERT INTO events (recording_id, line, at, ms, source_at, type, user_id, message_id, sequence,
    likes, gift_id, gift_name, diamonds, repeat_count, repeat_end, combo_count, group_id,
    recipient_id, text, extra)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
const insertSample = `
  INSERT INTO samples (recording_id, line, at, ms, viewers, hearts, total_user, popularity)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;

function typeId(db, name) {
  db.typeIds ??= new Map(db.all("SELECT name, id FROM event_types").map((t) => [t.name, t.id]));
  let id = db.typeIds.get(name);
  if (id == null) {
    id = db.get("INSERT INTO event_types (name) VALUES (?) RETURNING id", name).id;
    db.typeIds.set(name, id);
  }
  return id;
}

function insertRow(db, rec, line, row) {
  const at = time(row.at);
  if (at == null || typeof row.type !== "string" || !row.type) return false;
  if (rec.started == null && Number.isFinite(row.ms)) rec.started = at - row.ms;
  const ms = Number.isFinite(row.ms) ? Math.round(row.ms) : at - (rec.started ?? at);
  rec.ended = at;
  rec.max_ms = Math.max(rec.max_ms, ms);
  rec.quality ??= text(row.quality);
  if (row.type === "connected" && !rec.room_id && /^[1-9]\d*$/.test(String(row.roomId ?? "")))
    rec.room_id = String(row.roomId);
  if (row.type === "videoStart") rec.video_started ??= at;
  if (sampleTypes.has(row.type))
    db.run(insertSample, rec.id, line, at, ms, int(row.viewers), int(row.hearts),
      int(row.totalUser), int(row.popularity));
  if (sampleOnly.has(row.type)) return true;

  let userId = null;
  const key = interactionTypes.has(row.type) && personKey(row);
  if (key) {
    const p = row.profile ?? {};
    const profile = json(Object.fromEntries(userFields.map((f) =>
      [f, ["followers", "following"].includes(f) ? int(p[f]) : p[f]])));
    userId = db.get(upsertUser, key, text(row.userId), text(p.secUid), text(row.username),
      text(row.nickname), text(p.avatarUrl), profile, at, at).id;
  }
  const extra = {};
  for (const [k, v] of Object.entries(row)) if (!known.has(k)) extra[k] = v;
  // Relations to this host belong to the event, not the user. Avatar URLs expire.
  if (row.profile) {
    const { avatarUrl, secUid, ...rest } = row.profile;
    for (const f of userFields) delete rest[f];
    if (Object.values(rest).some((v) => v != null)) extra.profile = rest;
  }
  const comment = typeof row.comment === "string" && row.comment ? row.comment : null;
  const { lastInsertRowid } = db.run(insertEvent, rec.id, line, at, ms, time(row.sourceAt),
    typeId(db, row.type), userId, text(row.messageId), int(row.sequence),
    row.type === "like" ? int(row.likes) : null, text(row.giftId), text(row.gift),
    int(row.diamondsPerGift), int(row.repeatCount), int(row.repeatEnd), int(row.comboCount),
    text(row.groupId), text(row.recipientId), comment, json(extra));
  if (comment) db.run("INSERT INTO events_fts (rowid, text) VALUES (?, ?)", lastInsertRowid, searchText(comment));
  return true;
}

// Web and recorder may read the same file at once. The cursor check makes the
// second pass stop instead of inserting the same lines twice.
class Conflict extends Error {}

function saveBatch(db, rec, lines, cursor) {
  db.transaction(() => {
    const stored = db.get("SELECT ingested_bytes FROM recordings WHERE id = ?", rec.id);
    if (stored?.ingested_bytes !== rec.ingested_bytes) throw new Conflict();
    let skipped = 0;
    for (const { line, text } of lines) {
      if (!text.trim()) continue;
      let row;
      try {
        row = JSON.parse(text);
      } catch {
        skipped++;
        continue;
      }
      if (!row || typeof row !== "object" || !insertRow(db, rec, line, row)) skipped++;
    }
    rec.ingested_bytes = cursor.bytes;
    rec.ingested_lines = cursor.lines;
    rec.skipped_lines += skipped;
    db.run(`UPDATE recordings SET room_id = ?, quality = ?, started = ?, ended = ?, max_ms = ?,
      video_started = ?, ingested_bytes = ?, ingested_lines = ?, skipped_lines = ? WHERE id = ?`,
      rec.room_id, rec.quality, rec.started, rec.ended, rec.max_ms, rec.video_started,
      rec.ingested_bytes, rec.ingested_lines, rec.skipped_lines, rec.id);
  });
}

export function deleteRecording(db, nodeId, folder) {
  db.transaction(() => {
    const rec = db.get("SELECT id FROM recordings WHERE node_id = ? AND folder = ?", nodeId, folder);
    if (!rec) return;
    db.run(`DELETE FROM events_fts WHERE rowid IN
      (SELECT id FROM events WHERE recording_id = ? AND text IS NOT NULL)`, rec.id);
    db.run("DELETE FROM recordings WHERE id = ?", rec.id);
  });
}

// Reads events.jsonl from the last ingested byte up to the last complete line.
// A trailing line without \n may still be written, so it waits for next time.
export async function ingest(db, options) {
  for (let attempt = 0; ; attempt++) {
    const result = await ingestOnce(db, options);
    // The other process made progress; continue from its cursor.
    if (!result.conflict || attempt >= 20) return result;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

async function ingestOnce(db, { nodeId, dir, disk = "", close = false }) {
  const folder = basename(dir);
  const file = join(dir, "events.jsonl");
  const size = (await stat(file).catch(() => null))?.size ?? 0;
  let rec = db.get("SELECT * FROM recordings WHERE node_id = ? AND folder = ?", nodeId, folder);
  // The primary packs a finished journal; what it held is already stored.
  if (!size && rec && existsSync(file + ".zst")) return { id: rec.id, added: 0 };
  if (rec?.closed && close && rec.summary != null && size === rec.ingested_bytes)
    return { id: rec.id, added: 0 };
  // A shorter file was replaced; start over rather than mix two versions.
  if (rec && size < rec.ingested_bytes) {
    deleteRecording(db, nodeId, folder);
    rec = null;
  }
  rec ??= db.get(`INSERT INTO recordings (node_id, folder, channel, disk) VALUES (?, ?, ?, ?)
    ON CONFLICT (node_id, folder) DO UPDATE SET disk = excluded.disk RETURNING *`,
    nodeId, folder, channelOf(folder), disk);
  if (rec.disk !== disk) db.run("UPDATE recordings SET disk = ? WHERE id = ?", disk, rec.id);
  let added = 0;
  if (size > rec.ingested_bytes) {
    const handle = await open(file, "r");
    try {
      const cursor = { bytes: rec.ingested_bytes, lines: rec.ingested_lines };
      let position = rec.ingested_bytes;
      let carry = Buffer.alloc(0);
      let lines = [];
      while (position < size) {
        const buffer = Buffer.alloc(Math.min(chunkBytes, size - position));
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, position);
        if (!bytesRead) break;
        position += bytesRead;
        let data = Buffer.concat([carry, buffer.subarray(0, bytesRead)]);
        let start = 0;
        for (let end = data.indexOf(10); end !== -1; end = data.indexOf(10, start)) {
          cursor.bytes += end - start + 1;
          cursor.lines++;
          lines.push({ line: cursor.lines, text: data.toString("utf8", start, end) });
          start = end + 1;
          if (lines.length >= batchLines) {
            saveBatch(db, rec, lines, cursor);
            added += lines.length;
            lines = [];
            // node:sqlite is synchronous: let the manager tick and socket run.
            await yieldLoop();
          }
        }
        carry = data.subarray(start);
      }
      if (lines.length) {
        saveBatch(db, rec, lines, cursor);
        added += lines.length;
      }
    } catch (error) {
      if (!(error instanceof Conflict)) throw error;
      return { id: rec.id, added, conflict: true };
    } finally {
      await handle.close();
    }
  }
  if (close) {
    const summary = await readFile(join(dir, "summary.json"), "utf8").catch(() => null);
    // files_dirty: a secondary sends summary, music and images once it ends.
    db.run(`UPDATE recordings SET files_dirty = CASE WHEN closed = 0 THEN 1 ELSE files_dirty END,
      closed = 1, summary = coalesce(?, summary) WHERE id = ?`, summary, rec.id);
  }
  return { id: rec.id, added };
}

// system-events.jsonl of one machine: small lines, read up to the last \n.
// seq is the line number, so reading the same part twice inserts nothing.
export function ingestSystem(db, nodeId, file, maxBytes = 4 << 20) {
  const size = statSync(file, { throwIfNoEntry: false })?.size ?? 0;
  const cursor = db.get("SELECT * FROM system_files WHERE node_id = ?", nodeId) ??
    { ingested_bytes: 0, ingested_lines: 0 };
  if (size < cursor.ingested_bytes) {
    // The file was replaced: read it again from the start.
    cursor.ingested_bytes = 0;
    cursor.ingested_lines = 0;
  }
  if (size <= cursor.ingested_bytes) return 0;
  const length = Math.min(size - cursor.ingested_bytes, maxBytes);
  const buffer = Buffer.alloc(length);
  const handle = openSync(file, "r");
  try {
    readSync(handle, buffer, 0, length, cursor.ingested_bytes);
  } finally {
    closeSync(handle);
  }
  const end = buffer.lastIndexOf(10);
  if (end < 0) return 0;
  const lines = buffer.toString("utf8", 0, end).split("\n");
  db.transaction(() => {
    let seq = cursor.ingested_lines;
    for (const text of lines) {
      seq++;
      let row;
      try {
        row = JSON.parse(text);
      } catch {
        continue;
      }
      const at = Date.parse(row?.at);
      if (!Number.isFinite(at) || typeof row.type !== "string") continue;
      db.run(`INSERT INTO system_events (node_id, seq, at, type, channel, folder, data) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (node_id, seq) DO NOTHING`,
      nodeId, seq, at, row.type, row.channel ?? null, row.folder ?? null, row.data ? JSON.stringify(row.data) : null);
    }
    db.run(`INSERT INTO system_files (node_id, ingested_bytes, ingested_lines) VALUES (?, ?, ?)
      ON CONFLICT (node_id) DO UPDATE SET ingested_bytes = excluded.ingested_bytes, ingested_lines = excluded.ingested_lines`,
    nodeId, cursor.ingested_bytes + end + 1, seq);
  });
  return lines.length;
}

export function systemEvents(db, { channel, node, types, since = 0, limit = 200 } = {}) {
  const where = ["at >= ?"];
  const params = [since];
  if (channel) where.push("channel = ?") && params.push(channel);
  if (node) where.push("node_id = ?") && params.push(node);
  if (types?.length) where.push(`type IN (${types.map(() => "?").join(", ")})`) && params.push(...types);
  return db.all(`SELECT node_id, seq, at, type, channel, folder, data FROM system_events
    WHERE ${where.join(" AND ")} ORDER BY at DESC, seq DESC LIMIT ?`, ...params, limit)
    .map((r) => ({ ...r, data: r.data ? JSON.parse(r.data) : undefined }));
}

// One ingest at a time: two passes over the same file would insert twice.
export class Ingester {
  constructor(db, nodeId) {
    this.db = db;
    this.nodeId = nodeId;
    this.queue = new Map();
    this.running = null;
  }

  // nodeId: the primary also reads journals other machines sent to archive/.
  add(dir, { disk = "", close = false, nodeId = this.nodeId } = {}) {
    const queued = this.queue.get(dir);
    if (queued) queued.close ||= close;
    else this.queue.set(dir, { dir, disk, close, nodeId });
    return (this.running ??= this.drain());
  }

  system(nodeId, file) {
    try {
      return ingestSystem(this.db, nodeId, file);
    } catch (error) {
      console.warn("Không nạp được sự kiện vận hành:", error.message);
    }
  }

  async drain() {
    try {
      while (this.queue.size) {
        const [dir, job] = this.queue.entries().next().value;
        this.queue.delete(dir);
        try {
          await ingest(this.db, job);
        } catch (error) {
          // An unplugged disk or full volume: retried on the next pass.
          if (!this.warned?.has(dir)) {
            (this.warned ??= new Set()).add(dir);
            console.warn("Không nạp được sự kiện vào database:", basename(dir), error.message);
          }
        }
      }
    } finally {
      this.running = null;
    }
  }
}

export const giftColumns = `e.at, u.tiktok_id, u.sec_uid, u.username, u.nickname, e.message_id,
  e.group_id, e.gift_id, e.gift_name, e.diamonds, e.repeat_count, e.combo_count, e.recipient_id`;

// A gift row in the journal's field names, as giftEvents() expects.
export function giftRow(g) {
  return {
    type: "gift",
    at: g.at,
    userId: g.tiktok_id ?? undefined,
    username: g.username ?? undefined,
    nickname: g.nickname ?? undefined,
    profile: g.sec_uid ? { secUid: g.sec_uid } : undefined,
    messageId: g.message_id ?? undefined,
    groupId: g.group_id ?? undefined,
    giftId: g.gift_id ?? undefined,
    gift: g.gift_name ?? undefined,
    diamondsPerGift: g.diamonds ?? undefined,
    repeatCount: g.repeat_count ?? undefined,
    comboCount: g.combo_count ?? undefined,
    recipientId: g.recipient_id ?? undefined,
  };
}

// Same shape as reduceRecording() in channel-stats.js, read from SQL.
// dedupe: skip a chat or other message already stored by another recording
// of the same room (quality switch, or two machines on one LIVE). Gifts keep
// every row: giftEvents() merges combo updates and drops repeats itself.
export function recordingData(db, id, { dedupe = false, names = true } = {}) {
  const rec = db.get("SELECT * FROM recordings WHERE id = ?", id);
  if (!rec) return null;
  const unique = dedupe && rec.room_id ? `AND NOT (e.message_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM events x JOIN recordings rx ON rx.id = x.recording_id
      WHERE x.message_id = e.message_id AND x.type = e.type AND x.id < e.id AND rx.room_id = ?))` : "";
  const params = unique ? [id, rec.room_id] : [id];
  const counts = Object.fromEntries(types.map((type) => [type, 0]));
  let likes = 0;
  for (const row of db.all(`SELECT t.name, count(*) AS n,
      sum(CASE WHEN t.name = 'like' THEN coalesce(e.likes, 1) ELSE 0 END) AS likes
      FROM events e JOIN event_types t ON t.id = e.type WHERE e.recording_id = ? ${unique}
      GROUP BY e.type`, ...params)) {
    if (!interactionTypes.has(row.name)) continue;
    counts[row.name] = row.n;
    likes += row.likes;
  }
  // Names are optional: channel stats only need them for the top lists.
  const typeOf = (name) => db.get("SELECT id FROM event_types WHERE name = ?", name)?.id ?? -1;
  const people = new Map();
  for (const p of db.all(`SELECT u.key, ${names ? "u.username, u.nickname, u.avatar_url," : ""}
      count(*) AS events, sum(e.type = ?) AS chat,
      sum(CASE WHEN e.type = ? THEN coalesce(e.likes, 1) ELSE 0 END) AS likes
      FROM events e JOIN users u ON u.id = e.user_id
      WHERE e.recording_id = ? ${unique} GROUP BY e.user_id`, typeOf("chat"), typeOf("like"), ...params))
    people.set(p.key, {
      events: p.events, chat: p.chat, likes: p.likes,
      username: p.username ?? undefined, nickname: p.nickname ?? undefined,
      avatarUrl: p.avatar_url ?? undefined,
    });
  const gifts = db.all(`SELECT ${giftColumns} FROM events e JOIN event_types t ON t.id = e.type
      LEFT JOIN users u ON u.id = e.user_id
      WHERE e.recording_id = ? AND t.name = 'gift' ORDER BY e.line`, id).map(giftRow);
  const peak = db.get("SELECT max(viewers) AS v FROM samples WHERE recording_id = ?", id).v;
  const hearts = db.get(`SELECT hearts FROM samples WHERE recording_id = ? AND hearts IS NOT NULL
    ORDER BY line DESC LIMIT 1`, id)?.hearts ?? null;
  const samples = db.all("SELECT ms, viewers FROM samples WHERE recording_id = ? ORDER BY line", id);
  return {
    roomId: rec.room_id,
    started: rec.started,
    ended: rec.ended,
    ms: rec.max_ms,
    counts,
    likes,
    peakViewers: peak,
    lastHearts: hearts,
    gifts,
    people,
    ...viewerAverage(samples),
  };
}

// Comments and gift coins of one live, for the session rail. recIds are its
// recordings in order; a comment stored by two of them counts once.
export function liveTotals(db, recIds) {
  const marks = recIds.map(() => "?").join(",");
  const typeOf = (name) => db.get("SELECT id FROM event_types WHERE name = ?", name)?.id ?? -1;
  // "+type" keeps SQLite on events_recording; the type index scans every recording.
  const chat = db.get(`SELECT count(DISTINCT message_id) + coalesce(sum(message_id IS NULL), 0) AS n
    FROM events WHERE +type = ? AND recording_id IN (${marks})`, typeOf("chat"), ...recIds).n;
  const gift = typeOf("gift");
  const rows = recIds.flatMap((id) => db.all(`SELECT ${giftColumns} FROM events e
    LEFT JOIN users u ON u.id = e.user_id
    WHERE e.recording_id = ? AND +e.type = ? ORDER BY e.line`, id, gift).map(giftRow));
  const { coins, unknown } = giftEvents(rows);
  return { chat, coins, unknownCoins: unknown };
}

// Latest display names for people picked by summarize().
export function fillNames(db, lists) {
  for (const person of lists.flat()) {
    const user = db.get("SELECT username, nickname, avatar_url FROM users WHERE key = ?", person.key);
    if (!user) continue;
    person.username ??= user.username ?? undefined;
    person.nickname ??= user.nickname ?? undefined;
    person.avatarUrl ??= user.avatar_url ?? undefined;
  }
}
