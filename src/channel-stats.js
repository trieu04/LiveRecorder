import { giftEvents } from "../public/gifts.js";
import { types } from "./analysis.js";
import { fillNames, ingest, recordingData } from "./db/events.js";
import { personKey } from "./participants.js";

export { personKey };

const hour = 3600000;
const day = 24 * hour;
// The web interface shows Vietnam time (UTC+7, no daylight saving).
const zoneOffset = 7 * hour;
const top = 10;

function counter(value) {
  return Number.isFinite(value) ? value : null;
}

// Fold one events.jsonl into totals. The web reads the same shape from SQL
// (recordingData); this reader stays as the reference for checks and tests.
export function reduceRecording(lines) {
  const data = {
    roomId: null,
    started: null,
    ended: null,
    ms: 0,
    counts: Object.fromEntries(types.map((type) => [type, 0])),
    likes: 0,
    peakViewers: null,
    lastHearts: null,
    gifts: [],
    people: new Map(),
  };
  for (const line of lines) {
    if (!line.trim()) continue;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      continue;
    }
    const at = Date.parse(row.at);
    if (Number.isFinite(at)) {
      if (data.started == null && Number.isFinite(row.ms)) data.started = at - row.ms;
      data.ended = at;
    }
    if (Number.isFinite(row.ms)) data.ms = Math.max(data.ms, row.ms);
    if (row.type === "connected" && row.roomId && !data.roomId && /^[1-9]\d*$/.test(String(row.roomId)))
      data.roomId = String(row.roomId);
    const viewers = counter(row.viewers);
    if (viewers != null) data.peakViewers = Math.max(data.peakViewers ?? 0, viewers);
    const hearts = counter(row.hearts);
    if (hearts != null) data.lastHearts = hearts;
    if (!types.includes(row.type)) continue;
    data.counts[row.type]++;
    const likes = row.type === "like" ? (counter(row.likes) ?? 1) : 0;
    data.likes += likes;
    const key = personKey(row);
    if (key) {
      let person = data.people.get(key);
      if (!person) data.people.set(key, (person = { events: 0, chat: 0, likes: 0 }));
      if (row.username) person.username = row.username;
      if (row.nickname) person.nickname = row.nickname;
      if (row.profile?.avatarUrl) person.avatarUrl = row.profile.avatarUrl;
      person.events++;
      if (row.type === "chat") person.chat++;
      person.likes += likes;
    }
    if (row.type === "gift") {
      // Keep only what giftEvents needs to merge combos and price them.
      data.gifts.push({
        type: "gift",
        at,
        userId: row.userId,
        username: row.username,
        nickname: row.nickname,
        profile: row.profile?.secUid ? { secUid: row.profile.secUid } : undefined,
        messageId: row.messageId,
        groupId: row.groupId,
        giftId: row.giftId,
        gift: row.gift,
        diamondsPerGift: row.diamondsPerGift,
        repeatCount: row.repeatCount,
        comboCount: row.comboCount,
        recipientId: row.recipientId,
      });
    }
  }
  return data;
}

// Hours of the day (UTC+7) that a span of wall time touches.
export function hoursCovered(start, end, into = new Set()) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return into;
  const first = Math.floor((start + zoneOffset) / hour);
  const last = Math.floor((end + zoneOffset) / hour);
  for (let h = first; h <= Math.min(last, first + 23); h++) into.add(((h % 24) + 24) % 24);
  return into;
}

// Group recordings into lives exactly like the library: same account and room ID.
export function groupLives(items) {
  const groups = new Map();
  for (const item of items) {
    const key = item.data.roomId ?? "recording:" + item.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups.values()].map((sources) =>
    sources.sort((a, b) => a.data.started - b.data.started),
  );
}

function weightedAverage(sources) {
  const known = sources.filter((s) => Number.isFinite(s.averageViewers));
  if (!known.length) return null;
  const weight = known.reduce((n, s) => n + (s.viewerMs || 0), 0);
  return weight
    ? Math.round(known.reduce((n, s) => n + s.averageViewers * (s.viewerMs || 0), 0) / weight)
    : Math.round(known.reduce((n, s) => n + s.averageViewers, 0) / known.length);
}

export function summarize(groups, { since = 0, active = new Set() } = {}) {
  const lives = [];
  const people = new Map();
  const giftKinds = new Map();
  const hours = Array(24).fill(0);
  const totals = {
    lives: 0,
    recordings: 0,
    ms: 0,
    coins: 0,
    units: 0,
    unknown: 0,
    likes: 0,
    counts: Object.fromEntries(types.map((type) => [type, 0])),
    peakViewers: null,
    first: null,
    last: null,
  };
  for (const sources of groups) {
    const data = sources.map((s) => s.data);
    const started = data[0].started;
    if (!Number.isFinite(started) || started < since) continue;
    const ended = Math.max(...data.map((d) => d.ended ?? d.started));
    const gifts = giftEvents(data.flatMap((d) => d.gifts));
    const counts = Object.fromEntries(types.map((type) => [type, data.reduce((n, d) => n + d.counts[type], 0)]));
    const audience = new Map();
    for (const d of data)
      for (const [key, p] of d.people) {
        const seen = audience.get(key);
        if (!seen) audience.set(key, { ...p });
        else {
          Object.assign(seen, { username: p.username ?? seen.username, nickname: p.nickname ?? seen.nickname, avatarUrl: p.avatarUrl ?? seen.avatarUrl });
          seen.events += p.events;
          seen.chat += p.chat;
          seen.likes += p.likes;
        }
      }
    const gifters = new Map();
    for (const gift of gifts.gifts) {
      const key = personKey(gift);
      if (!key) continue;
      const sum = gifters.get(key) ?? { coins: 0, units: 0, unknown: 0 };
      sum.units += gift.repeatCount;
      if (gift.coins == null) sum.unknown += gift.repeatCount;
      else sum.coins += gift.coins;
      gifters.set(key, sum);
      const kind = String(gift.giftId || gift.gift || "?");
      const entry = giftKinds.get(kind) ?? { name: gift.gift || "Quà " + kind, unitCoins: gift.unitCoins, units: 0, coins: 0, senders: new Set() };
      entry.units += gift.repeatCount;
      entry.coins += gift.coins ?? 0;
      entry.unitCoins ??= gift.unitCoins;
      entry.senders.add(key);
      giftKinds.set(kind, entry);
    }
    for (const [key, p] of audience) {
      let person = people.get(key);
      if (!person) people.set(key, (person = { key, lives: 0, events: 0, chat: 0, likes: 0, coins: 0, units: 0, unknown: 0 }));
      person.lives++;
      person.username = p.username ?? person.username;
      person.nickname = p.nickname ?? person.nickname;
      person.avatarUrl = p.avatarUrl ?? person.avatarUrl;
      person.events += p.events;
      person.chat += p.chat;
      person.likes += p.likes;
      const sent = gifters.get(key);
      if (sent) {
        person.coins += sent.coins;
        person.units += sent.units;
        person.unknown += sent.unknown;
      }
    }
    const covered = new Set();
    for (const d of data) hoursCovered(d.started, d.ended, covered);
    for (const h of covered) hours[h]++;
    const peaks = data.map((d) => d.peakViewers).filter(Number.isFinite);
    const live = {
      id: sources[0].id,
      ids: sources.map((s) => s.id),
      roomId: data[0].roomId,
      active: sources.some((s) => active.has(s.id)),
      started,
      ended,
      ms: data.reduce((n, d) => n + d.ms, 0),
      peakViewers: peaks.length ? Math.max(...peaks) : null,
      averageViewers: weightedAverage(data),
      lastHearts: data.findLast((d) => d.lastHearts != null)?.lastHearts ?? null,
      likes: data.reduce((n, d) => n + d.likes, 0),
      counts,
      coins: gifts.coins,
      units: gifts.units,
      unknown: gifts.unknown,
      people: audience.size,
      gifters: gifters.size,
    };
    lives.push(live);
    totals.lives++;
    totals.recordings += sources.length;
    totals.ms += live.ms;
    totals.coins += live.coins;
    totals.units += live.units;
    totals.unknown += live.unknown;
    totals.likes += live.likes;
    for (const type of types) totals.counts[type] += counts[type];
    if (live.peakViewers != null) totals.peakViewers = Math.max(totals.peakViewers ?? 0, live.peakViewers);
    totals.first = Math.min(totals.first ?? started, started);
    totals.last = Math.max(totals.last ?? ended, ended);
  }
  lives.sort((a, b) => a.started - b.started);
  // Weight each live's mean by its recorded time, as the library does per live.
  const timed = lives.filter((l) => Number.isFinite(l.averageViewers));
  const weight = timed.reduce((n, l) => n + l.ms, 0);
  totals.averageViewers = !timed.length ? null
    : weight ? Math.round(timed.reduce((n, l) => n + l.averageViewers * l.ms, 0) / weight)
    : Math.round(timed.reduce((n, l) => n + l.averageViewers, 0) / timed.length);
  const everyone = [...people.values()];
  totals.people = everyone.length;
  totals.returning = everyone.filter((p) => p.lives > 1).length;
  totals.gifters = everyone.filter((p) => p.units > 0).length;
  const pick = (list, score) => list.filter((p) => score(p) > 0).sort((a, b) => score(b) - score(a)).slice(0, top);
  const slim = ({ key, username, nickname, avatarUrl, lives, chat, likes, coins, units, unknown, events }) =>
    ({ key, username, nickname, avatarUrl, lives, chat, likes, coins, units, unknown, events });
  return {
    totals,
    lives,
    hours,
    topGifters: pick(everyone, (p) => p.coins * 1e6 + p.units).map(slim),
    topChatters: pick(everyone, (p) => p.chat).map(slim),
    topLoyal: pick(everyone.filter((p) => p.lives > 1), (p) => p.lives * 1e6 + p.events).map(slim),
    topGifts: [...giftKinds.values()]
      .sort((a, b) => b.coins - a.coins || b.units - a.units)
      .slice(0, top)
      .map(({ senders, ...gift }) => ({ ...gift, senders: senders.size })),
  };
}

// recordingData of a recording changes only when more lines arrive, the live
// ends, or a recording of the same room is added or removed (duplicates).
const dataCache = new WeakMap();
function cachedData(db, rec) {
  const rooms = rec.room_id ? db.get("SELECT count(*) AS n FROM recordings WHERE room_id = ?", rec.room_id).n : 0;
  const key = `${rec.ingested_lines}:${rec.ended}:${rec.max_ms}:${rooms}`;
  let cache = dataCache.get(db);
  if (!cache) dataCache.set(db, (cache = new Map()));
  const hit = cache.get(rec.id);
  if (hit?.key === key) return hit.data;
  const data = recordingData(db, rec.id, { dedupe: true, names: false });
  cache.set(rec.id, { key, data });
  return data;
}

// index: id -> { dir, disk }. Lines the recorder has not copied into
// events.sqlite yet are read first.
async function recordingItems(ids, index, { db, nodeId }) {
  const items = [];
  for (const id of ids) {
    // Archived sessions (primary) were stored as they arrived.
    const { dir, disk = "", node: owner = nodeId } = index.get(id);
    // A disk read error keeps what was stored before.
    if (disk !== "archive") await ingest(db, { nodeId: owner, dir, disk }).catch(() => null);
    const rec = db.get(`SELECT id, room_id, ingested_lines, ended, max_ms FROM recordings
      WHERE node_id = ? AND folder = ?`, owner, id);
    const data = rec && cachedData(db, rec);
    if (data && Number.isFinite(data.started)) items.push({ id, data });
  }
  return items;
}

// Recording IDs start with the account name, a dash and the start date.
export function folderChannel(id) {
  return /^([\w.]+)-\d{4}-/.exec(id)?.[1].toLowerCase() ?? null;
}

// A LIVE check found the channel on air. It belongs to a recorded live when it
// falls inside one, or within a check round before or after it (the plan
// check that started the recording, a check just after a manual stop).
const checkSlack = 20 * 60000;
// Uncovered on-air checks closer than this belong to the same missed live.
const missedGap = 45 * 60000;

// How many lives the checks saw and how many of them were recorded. Only
// counts from the first check in the period, since older lives were never
// checked. null when no check has seen the channel on air.
export function coverage(lives, checks, since = 0, now = Date.now()) {
  const inRange = checks.filter((c) => c.at >= since).sort((a, b) => a.at - b.at);
  if (!inRange.length) return null;
  const from = inRange[0].at;
  const spans = lives.map((l) => [l.started - checkSlack, (l.ended ?? now) + checkSlack]);
  let missed = 0, last = -Infinity, lastSeen = null;
  for (const c of inRange) {
    if (!c.live) continue;
    if (spans.some(([a, b]) => c.at >= a && c.at <= b)) continue;
    if (c.at - last > missedGap) missed++;
    last = c.at;
    lastSeen = c.at;
  }
  const recorded = lives.filter((l) => (l.ended ?? now) >= from).length;
  if (!recorded && !missed) return null;
  return { recorded, missed, from, lastMissed: lastSeen };
}

// LIVE checks of every machine since a time, by channel. One channel or all.
function checksOf(db, since, channel = null) {
  const byChannel = new Map();
  const rows = channel
    ? db.all("SELECT channel, at, data FROM system_events WHERE type = 'check' AND channel = ? AND at >= ?", channel, since)
    : db.all("SELECT channel, at, data FROM system_events WHERE type = 'check' AND at >= ?", since);
  for (const row of rows) {
    let live = false;
    try {
      live = JSON.parse(row.data)?.live === true;
    } catch {}
    if (!byChannel.has(row.channel)) byChannel.set(row.channel, []);
    byChannel.get(row.channel).push({ at: row.at, live });
  }
  return byChannel;
}

export async function channelStats(user, index, { days = 0, active = new Set(), db, nodeId, now = Date.now() } = {}) {
  const key = user.toLowerCase();
  const ids = [...index.keys()].filter((id) => folderChannel(id) === key);
  const items = await recordingItems(ids, index, { db, nodeId });
  const since = days > 0 ? now - days * day : 0;
  const stats = summarize(groupLives(items), { since, active });
  fillNames(db, [stats.topGifters, stats.topChatters, stats.topLoyal]);
  const seen = coverage(stats.lives, checksOf(db, since, key).get(key) ?? [], since, now);
  return { user: key, days, ...stats, coverage: seen };
}

const perHour = (value, ms) => (ms > 0 && Number.isFinite(value) ? value / (ms / hour) : null);

// One row per channel for the market table: every channel with a recorded
// live in the period, and channels the checks saw on air but never recorded.
export async function marketStats(index, { days = 0, active = new Set(), db, nodeId, now = Date.now() } = {}) {
  const since = days > 0 ? now - days * day : 0;
  const byChannel = new Map();
  for (const id of index.keys()) {
    const channel = folderChannel(id);
    if (!channel) continue;
    if (!byChannel.has(channel)) byChannel.set(channel, []);
    byChannel.get(channel).push(id);
  }
  const checks = checksOf(db, since);
  const rows = [];
  for (const [channel, ids] of byChannel) {
    const items = await recordingItems(ids, index, { db, nodeId });
    const { totals: t, lives } = summarize(groupLives(items), { since, active });
    const seen = coverage(lives, checks.get(channel) ?? [], since, now);
    if (!t.lives && !seen?.missed) continue;
    rows.push({
      channel,
      lives: t.lives,
      recordings: t.recordings,
      ms: t.ms,
      averageViewers: t.averageViewers,
      peakViewers: t.peakViewers,
      coins: t.coins,
      unknown: t.unknown,
      gifters: t.gifters,
      people: t.people,
      returning: t.returning,
      chat: t.counts.chat,
      follows: t.counts.follow,
      coinsPerHour: perHour(t.coins, t.ms),
      chatPerHour: perHour(t.counts.chat, t.ms),
      followsPerHour: perHour(t.counts.follow, t.ms),
      returningRate: t.lives > 1 && t.people ? t.returning / t.people : null,
      active: lives.some((l) => l.active),
      first: t.first,
      last: t.last,
      trend: lives.map((l) => ({ started: l.started, averageViewers: l.averageViewers })),
      coverage: seen,
    });
    byChannel.delete(channel);
  }
  // Channels seen on air by the checks that have no recording at all.
  for (const [channel, list] of checks) {
    if (rows.some((r) => r.channel === channel) || byChannel.has(channel)) continue;
    const seen = coverage([], list, since, now);
    if (!seen?.missed) continue;
    rows.push({
      channel, lives: 0, recordings: 0, ms: 0, averageViewers: null, peakViewers: null,
      coins: 0, unknown: 0, gifters: 0, people: 0, returning: 0, chat: 0, follows: 0,
      coinsPerHour: null, chatPerHour: null, followsPerHour: null, returningRate: null,
      active: false, first: null, last: null, trend: [], coverage: seen,
    });
  }
  const firstCheck = db.get("SELECT min(at) AS at FROM system_events WHERE type = 'check'")?.at ?? null;
  return { days, channels: rows, checksSince: firstCheck };
}
