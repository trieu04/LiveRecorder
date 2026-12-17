import { giftEvents } from "../../public/gifts.js";
import { giftColumns, giftRow, searchText } from "./events.js";

const maxTerms = 8;
// A message seen by two recordings of one room counts once.
const firstCopy = `NOT (e.message_id IS NOT NULL AND EXISTS (
  SELECT 1 FROM events x JOIN recordings rx ON rx.id = x.recording_id
  WHERE x.message_id = e.message_id AND x.type = e.type AND x.id < e.id
    AND rx.room_id = r.room_id))`;

// Words become quoted FTS terms, so user input never reaches FTS syntax.
// The last word also matches as a prefix while typing.
export function matchQuery(text) {
  const words = searchText(String(text ?? "").normalize("NFC")).match(/[\p{L}\p{N}_]+/gu) ?? [];
  return words.slice(0, maxTerms).map((word, i, all) =>
    '"' + word + '"' + (i === all.length - 1 ? "*" : "")).join(" ");
}

function person(row) {
  return row.key ? {
    key: row.key,
    username: row.username ?? undefined,
    nickname: row.nickname ?? undefined,
    avatarUrl: row.avatar_url ?? undefined,
  } : null;
}

export function searchComments(db, { q, channel, limit = 50 }) {
  const match = matchQuery(q);
  if (!match) return { results: [], more: false };
  const rows = db.all(`SELECT e.at, e.ms, e.text, r.folder, r.channel, r.room_id,
      u.key, u.username, u.nickname, u.avatar_url
    FROM events_fts f JOIN events e ON e.id = f.rowid
    JOIN recordings r ON r.id = e.recording_id LEFT JOIN users u ON u.id = e.user_id
    WHERE events_fts MATCH ? AND (? IS NULL OR r.channel = ?) AND ${firstCopy}
    ORDER BY e.at DESC LIMIT ?`,
    match, channel ?? null, channel ?? null, limit + 1);
  return {
    results: rows.slice(0, limit).map((r) => ({
      at: r.at, ms: r.ms, text: r.text, folder: r.folder, channel: r.channel,
      roomId: r.room_id, person: person(r),
    })),
    more: rows.length > limit,
  };
}

// Every LIVE a viewer took part in, across channels, newest first.
export function viewerHistory(db, key, { lives: maxLives = 200, comments = 50 } = {}) {
  const user = db.get("SELECT * FROM users WHERE key = ?", key);
  if (!user) return null;
  const typeOf = (name) => db.get("SELECT id FROM event_types WHERE name = ?", name)?.id ?? -1;
  const rows = db.all(`SELECT r.channel, coalesce(r.room_id, 'recording:' || r.id) AS live,
      min(e.at) AS first, max(e.at) AS last, count(*) AS events, sum(e.type = ?) AS chat,
      sum(CASE WHEN e.type = ? THEN coalesce(e.likes, 1) ELSE 0 END) AS likes,
      min(r.folder) AS folder
    FROM events e JOIN recordings r ON r.id = e.recording_id
    WHERE e.user_id = ? AND ${firstCopy}
    GROUP BY r.channel, live ORDER BY first DESC`, typeOf("chat"), typeOf("like"), user.id);
  // Gifts merge combo updates per LIVE, as the review room does.
  const gifts = new Map();
  for (const g of db.all(`SELECT ${giftColumns}, coalesce(r.room_id, 'recording:' || r.id) AS live
      FROM events e JOIN recordings r ON r.id = e.recording_id LEFT JOIN users u ON u.id = e.user_id
      WHERE e.user_id = ? AND e.type = ? ORDER BY e.at`, user.id, typeOf("gift"))) {
    if (!gifts.has(g.live)) gifts.set(g.live, []);
    gifts.get(g.live).push(giftRow(g));
  }
  const lives = rows.map((row) => {
    const sent = giftEvents(gifts.get(row.live) ?? []);
    return { ...row, coins: sent.coins, units: sent.units, unknown: sent.unknown };
  });
  const channels = new Map();
  for (const live of lives) {
    const c = channels.get(live.channel) ?? { channel: live.channel, lives: 0, events: 0, chat: 0, likes: 0, coins: 0, units: 0, unknown: 0, last: 0 };
    for (const field of ["events", "chat", "likes", "coins", "units", "unknown"]) c[field] += live[field];
    c.lives++;
    c.last = Math.max(c.last, live.last);
    channels.set(live.channel, c);
  }
  const recent = db.all(`SELECT e.at, e.text, r.folder, r.channel FROM events e
      JOIN recordings r ON r.id = e.recording_id
    WHERE e.user_id = ? AND e.text IS NOT NULL AND ${firstCopy}
    ORDER BY e.at DESC LIMIT ?`, user.id, comments);
  let profile = {};
  try {
    profile = JSON.parse(user.profile ?? "{}");
  } catch {}
  return {
    person: { ...person(user), tiktokId: user.tiktok_id ?? undefined, profile },
    first: user.first_at,
    last: user.last_at,
    totals: {
      lives: lives.length,
      channels: channels.size,
      ...Object.fromEntries(["events", "chat", "likes", "coins", "units", "unknown"].map((field) =>
        [field, lives.reduce((n, l) => n + l[field], 0)])),
    },
    channels: [...channels.values()].sort((a, b) => b.lives - a.lives || b.events - a.events),
    lives: lives.slice(0, maxLives),
    comments: recent,
  };
}
