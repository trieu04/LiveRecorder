import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createInterface } from "node:readline";
import { join } from "node:path";
import { giftEvents } from "../public/gifts.js";
import { statsAverage, types } from "./analysis.js";

const hour = 3600000;
const day = 24 * hour;
// The web interface shows Vietnam time (UTC+7, no daylight saving).
const zoneOffset = 7 * hour;
const top = 10;

// Same identity order as the review room: TikTok ID, then Sec UID, then handle.
export function personKey(row) {
  if (row.userId) return "id:" + row.userId;
  if (row.profile?.secUid) return "sec:" + row.profile.secUid;
  if (row.username) return "name:" + String(row.username).toLowerCase();
}

function counter(value) {
  return Number.isFinite(value) ? value : null;
}

// Fold one events.jsonl into totals small enough to keep in memory per recording.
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

const recordings = new Map();
async function readRecording(dir) {
  const info = await stat(join(dir, "events.jsonl")).catch(() => null);
  if (!info?.size) return null;
  const csv = await stat(join(dir, "stats.csv")).catch(() => null);
  const key = [info.mtimeMs, info.size, csv?.size].join("/");
  const hit = recordings.get(dir);
  if (hit?.key === key) return hit.data;
  const data = (async () => {
    const input = createReadStream(join(dir, "events.jsonl"));
    const lines = [];
    for await (const line of createInterface({ input, crlfDelay: Infinity })) lines.push(line);
    const result = reduceRecording(lines);
    const stats = await readFile(join(dir, "stats.csv"), "utf8").catch(() => "");
    Object.assign(result, stats ? statsAverage(stats) : { averageViewers: null, viewerMs: 0 });
    return result;
  })();
  recordings.set(dir, { key, data });
  data.catch(() => recordings.delete(dir));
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

// index: id -> { dir }. Recording IDs start with the account name and a dash.
export async function channelStats(user, index, { days = 0, active = new Set() } = {}) {
  const prefix = user.toLowerCase() + "-";
  const ids = [...index.keys()].filter((id) => id.toLowerCase().startsWith(prefix) &&
    /^\d{4}-/.test(id.slice(prefix.length)));
  const items = (
    await Promise.all(ids.map(async (id) => {
      const data = await readRecording(index.get(id).dir).catch(() => null);
      return data && Number.isFinite(data.started) ? { id, data } : null;
    }))
  ).filter(Boolean);
  const since = days > 0 ? Date.now() - days * day : 0;
  return { user: user.toLowerCase(), days, ...summarize(groupLives(items), { since, active }) };
}
