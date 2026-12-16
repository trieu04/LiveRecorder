import { previewFrames } from "./previews.js";
import { interaction, archiveMessage, addParticipant } from "./participants.js";
import {
  appendFileSync,
  writeFileSync,
  createReadStream,
  existsSync,
  readdirSync,
  readFileSync,
} from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";

export const types = [
  "chat",
  "like",
  "gift",
  "member",
  "follow",
  "share",
  "questionNew",
  "emote",
  "subNotify",
  "social",
  "roomPin",
  "subPinEvent",
];

function counter(value) {
  if (
    !["number", "string", "bigint"].includes(typeof value) ||
    !/^\d+$/.test(String(value))
  )
    return null;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : null;
}

// Time-weighted mean viewers. Each sample counts until the next one; gaps while
// disconnected (null) do not count. Returns the mean and the weighted duration.
export function viewerAverage(samples) {
  let sum = 0, weight = 0, plain = 0, count = 0;
  for (let i = 0; i < samples.length; i++) {
    const { ms, viewers } = samples[i];
    if (viewers == null || !Number.isFinite(viewers)) continue;
    plain += viewers;
    count++;
    const next = samples[i + 1];
    const span = next ? next.ms - ms : 0;
    if (span > 0) {
      sum += viewers * span;
      weight += span;
    }
  }
  if (!count) return { averageViewers: null, viewerMs: 0 };
  return weight
    ? { averageViewers: Math.round(sum / weight), viewerMs: weight }
    : { averageViewers: Math.round(plain / count), viewerMs: 0 };
}

export function statsAverage(csv) {
  const samples = csv.trim().split("\n").slice(1).map((line) => {
    const [, ms, viewers] = line.split(",");
    return { ms: Number(ms), viewers: viewers === "" ? null : Number(viewers) };
  }).filter((s) => Number.isFinite(s.ms));
  return viewerAverage(samples);
}

export function journal(dir, quality) {
  const start = Date.now();
  let connected = false;
  let sequence = 0,
    roomId;
  let viewers = null,
    hearts = null;
  writeFileSync(join(dir, "stats.csv"), "at,ms,viewers,totalHearts\n");
  return (type, data = {}) => {
    const now = Date.now(),
      ms = now - start;
    const isInteraction = types.includes(type);
    if (type === "connected") roomId = data.roomId;
    // Webcast v3 uses total for both metrics, on different event types.
    const likes =
      type === "like" ? counter(data.count ?? data.likeCount) : undefined;
    if (type === "roomUser")
      viewers = counter(data.total ?? data.viewerCount) ?? viewers;
    if (type === "like") {
      const total = counter(data.total ?? data.totalLikeCount);
      if (total !== null && (total > 0 || (!likes && !hearts))) hearts = total;
    }
    if (type === "connected") {
      connected = true;
      viewers = counter(data.viewerCount);
      // The initial room response can report zero even with thousands of likes.
      hearts = counter(data.totalLikeCount) || null;
    }
    if (type === "disconnected") viewers = hearts = null;
    if (
      ["connected", "roomUser", "like", "disconnected", "sample"].includes(type)
    ) {
      appendFileSync(
        join(dir, "stats.csv"),
        [new Date(now).toISOString(), ms, viewers, hearts].join(",") + "\n",
      );
    }
    const row = {
      ms,
      at: new Date(now).toISOString(),
      type,
      viewers,
      hearts,
      quality,
      reason: data.reason,
      connected: quality === "none" ? connected : undefined,
      likes,
      ...(isInteraction ? interaction(type, data) : {}),
    };
    if (type === "connected" && typeof data.displayName === "string")
      row.displayName = data.displayName.trim() || undefined;
    if (type === "connected" || isInteraction) row.roomId ??= roomId;
    if (type === "roomUser") {
      row.totalUser = data.totalUser;
      row.popularity = data.popularity;
    }
    if (isInteraction) {
      row.sequence = ++sequence;
      appendFileSync(
        join(dir, "interactions.jsonl"),
        archiveMessage(row, data) + "\n",
      );
    }
    appendFileSync(
      join(dir, "events.jsonl"),
      JSON.stringify(row, (_, v) => (typeof v === "bigint" ? String(v) : v)) +
        "\n",
    );
  };
}

export async function analyze(dir) {
  const minutes = new Map(),
    participants = new Map();
  const rows = createInterface({
    input: createReadStream(join(dir, "events.jsonl")),
  });
  let initialZero = false,
    start = null,
    endedAt = null,
    peakViewersAt = null,
    peak = -1,
    lastHeartsAt = null,
    videoStartedAt = null;
  const stats = ["at,ms,viewers,totalHearts"];
  const samples = [];
  for await (const line of rows) {
    const e = JSON.parse(line);
    if (e.type === "connected") initialZero = e.hearts === 0;
    if (initialZero && e.hearts === 0) e.hearts = null;
    if (start === null && e.at) start = Date.parse(e.at) - e.ms;
    const instant = e.at ? Date.parse(e.at) : (start ?? 0) + e.ms;
    const at = start === null ? null : new Date(instant).toISOString();
    endedAt = at;
    if (e.type === "videoStart") videoStartedAt = at;
    if (e.viewers != null && e.viewers > peak) {
      peak = e.viewers;
      peakViewersAt = at;
    }
    if (e.hearts != null && ["connected", "like"].includes(e.type))
      lastHeartsAt = at;
    if (
      ["connected", "roomUser", "like", "disconnected", "sample"].includes(
        e.type,
      )
    ) {
      stats.push([at, e.ms, e.viewers, e.hearts].join(","));
      samples.push({ ms: e.ms, viewers: e.viewers ?? null });
    }
    const minute =
      Math.floor(instant / 60000) - Math.floor((start ?? 0) / 60000);
    const minuteAt =
      start === null
        ? null
        : new Date(Math.floor(instant / 60000) * 60000).toISOString();
    if (!minutes.has(minute))
      minutes.set(minute, {
        minuteAt,
        minute,
        peakViewers: null,
        lastTotalHearts: null,
        observedLikes: 0,
        ...Object.fromEntries(types.map((t) => [t, 0])),
      });
    const m = minutes.get(minute);
    if (e.viewers != null)
      m.peakViewers = Math.max(m.peakViewers ?? 0, e.viewers);
    if (e.hearts != null) m.lastTotalHearts = e.hearts;
    if (types.includes(e.type)) {
      m[e.type]++;
      addParticipant(participants, e);
    }
    if (e.type === "like") {
      if (e.likes == null) m.observedLikes = null;
      else if (m.observedLikes !== null) m.observedLikes += Number(e.likes);
    }
  }
  const values = [...minutes.values()];
  if (!values.length) throw Error("Nhật ký trống");
  writeFileSync(join(dir, "stats.csv"), stats.join("\n") + "\n");
  writeFileSync(
    join(dir, "minutes.csv"),
    [Object.keys(values[0]), ...values.map(Object.values)]
      .map((r) => r.join(","))
      .join("\n") + "\n",
  );
  const total = (key) => values.reduce((n, m) => n + m[key], 0);
  const intervalFile = join(dir, "media", "interval");
  const interval = existsSync(intervalFile)
    ? Number(readFileSync(intervalFile, "utf8"))
    : 0;
  const frames =
    videoStartedAt && interval
      ? readdirSync(join(dir, "media"))
          .filter((f) => /^frame-\d+\.jpg$/.test(f))
          .sort()
          .map((file) => {
            const offsetMs =
              Number.parseInt(file.slice(6), 10) * interval * 1000;
            return {
              file,
              offsetMs,
              at: new Date(Date.parse(videoStartedAt) + offsetMs).toISOString(),
            };
          })
      : [];
  if (start !== null && !videoStartedAt && existsSync(join(dir, "media"))) {
    for (const { file, ms } of previewFrames(readdirSync(join(dir, "media"))))
      frames.push({ file, offsetMs: ms, at: new Date(start + ms).toISOString() });
  }
  const people = [...participants.values()].sort(
    (a, b) => b.interactions - a.interactions,
  );
  writeFileSync(
    join(dir, "participants.json"),
    JSON.stringify(people, null, 2) + "\n",
  );
  const summary = {
    participantCount: people.length,
    frames,
    startedAt: start === null ? null : new Date(start).toISOString(),
    videoStartedAt,
    endedAt,
    peakViewersAt,
    lastHeartsAt,
    peakViewers: values.reduce(
      (p, m) => (m.peakViewers == null ? p : Math.max(p ?? 0, m.peakViewers)),
      null,
    ),
    ...viewerAverage(samples),
    lastTotalHearts:
      values.findLast((m) => m.lastTotalHearts != null)?.lastTotalHearts ??
      null,
    observedLikes: values.some((m) => m.observedLikes === null)
      ? null
      : total("observedLikes"),
    events: Object.fromEntries(types.map((t) => [t, total(t)])),
  };
  writeFileSync(
    join(dir, "summary.json"),
    JSON.stringify(summary, null, 2) + "\n",
  );
  return summary;
}
