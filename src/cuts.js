import { open, readFile } from "node:fs/promises";
import { join } from "node:path";

// Read only connection metadata, never infer the room from the account or date.
export async function connectionInfo(dir) {
  const file = await open(join(dir, "events.jsonl"), "r");
  try {
    const buffer = Buffer.alloc(65536);
    const { bytesRead } = await file.read(buffer);
    for (const line of buffer.toString("utf8", 0, bytesRead).split("\n")) {
      if (!line.trim()) continue;
      const row = JSON.parse(line);
      if (row.type !== "connected") continue;
      const value = row.roomId;
      const valid =
        (typeof value === "string" || Number.isSafeInteger(value)) &&
        /^[1-9]\d*$/.test(value);
      return {
        roomId: valid ? String(value) : null,
        displayName: typeof row.displayName === "string" ? row.displayName.trim() : undefined,
      };
    }
  } finally {
    await file.close();
  }
  return { roomId: null };
}

// Use the actual HLS segment lengths, excluding connection and shutdown time.
export async function playlist(dir, id) {
  const raw = await readFile(join(dir, "media", "play.m3u8"), "utf8").catch(
    () => "",
  );
  return parsePlaylist(raw, id);
}

// The segments of a play.m3u8, read here or fetched from another machine,
// with their addresses on this web.
export function parsePlaylist(raw, id) {
  let ms = 0,
    target = 1;
  const lines = [];
  for (const [, seconds, file] of String(raw ?? "").matchAll(
    /^#EXTINF:([\d.]+),[^\n]*\n(play\d+\.ts)\r?$/gm,
  )) {
    ms += Math.round(Number(seconds) * 1000);
    target = Math.max(target, Math.ceil(Number(seconds)));
    lines.push("#EXTINF:" + seconds + ",", "/media/" + id + "/" + file);
  }
  return { ms, target, lines };
}

export function continuous(parts, active) {
  const lines = [
    "#EXTM3U",
    "#EXT-X-VERSION:3",
    "#EXT-X-TARGETDURATION:" + Math.max(10, ...parts.map((p) => p.target)),
    "#EXT-X-MEDIA-SEQUENCE:0",
    "#EXT-X-PLAYLIST-TYPE:" + (active ? "EVENT" : "VOD"),
  ];
  for (const [i, part] of parts.entries()) {
    if (i) lines.push("#EXT-X-DISCONTINUITY");
    for (const line of part.lines) lines.push(line);
  }
  if (!active) lines.push("#EXT-X-ENDLIST");
  return lines.join("\n") + "\n";
}

export function lives(items, jobs) {
  const groups = new Map();
  for (const s of items) {
    const key =
      s.roomId
        ? s.id.split("-")[0].toLowerCase() + ":" + s.roomId
        : s.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  return Array.from(groups.values(), (sources) => {
    sources.sort((a, b) =>
      a.id
        .slice(a.id.indexOf("-"))
        .localeCompare(b.id.slice(b.id.indexOf("-"))),
    );
    const first = sources[0],
      last = sources.at(-1);
    const active = sources.find((s) => jobs.has(s.id));
    // A newly connected source joins the journal before its first HLS segment.
    const videos = sources.filter(
      (s) => s.playMs || (s.video && s.size && s !== active),
    );
    const audio = sources.findLast((s) => s.quality === "audio");
    const preview = [...sources].reverse().find((s) => s.thumb);
    const peaks = sources.map((s) => s.viewers).filter(Number.isFinite);
    // Weight each recording's average by the time it observed viewers.
    const averaged = sources.filter((s) => Number.isFinite(s.averageViewers));
    const weight = averaged.reduce((n, s) => n + (s.viewerMs || 0), 0);
    const averageViewers = !averaged.length ? null
      : weight ? Math.round(averaged.reduce((n, s) => n + s.averageViewers * (s.viewerMs || 0), 0) / weight)
      : Math.round(averaged.reduce((n, s) => n + s.averageViewers, 0) / averaged.length);
    return {
      ...first,
      sources,
      videoIds: videos.map((s) => s.id),
      video: videos.length > 0,
      quality: (videos.at(-1) ?? audio ?? active ?? first).quality,
      activeId: active?.id,
      status:
        active?.status ??
        (sources.some((s) => s.status === "partial") ? "partial" : last.status),
      displayName: sources.findLast((s) => s.displayName)?.displayName,
      avatar: sources.findLast((s) => s.avatar)?.avatar,
      thumb: preview?.thumb,
      thumbId: preview?.id,
      hearts: last.hearts,
      averageViewers,
      viewers: active
        ? active.viewers
        : peaks.length
          ? Math.max(...peaks)
          : null,
      totalSize: sources.reduce((n, s) => n + (s.totalSize ?? s.size), 0),
      size: sources.reduce((n, s) => n + s.size, 0),
      ms: sources.reduce((n, s) => n + (s.playMs || s.ms), 0),
    };
  }).sort((a, b) => b.started - a.started);
}
