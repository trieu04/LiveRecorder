import { previewFrames } from "./previews.js";

// A session recorded on another machine is described by osv from its copy,
// which has the journal but not the video, the playlist or most pictures. The
// web on the Mac fills those in from the file list of the machine that has
// the session (GET /v1/files/<id> on its media socket), so it can play the
// video and the LIVE straight from that machine.

// Files a session offers for download, as /data lists them.
export const downloads = [
  "audio.m4a",
  "video.mkv",
  "music.json",
  "minutes.csv",
  "stats.csv",
  "events.jsonl",
  "participants.json",
  "participants-supplement.json",
  "interactions.jsonl",
  "summary.json",
];

// files: [{ name, size }] as the media socket lists them. playMs: the length
// of its play.m3u8. live: still being recorded, so the newest frame is the
// picture of the session.
export function describeFiles(files, { playMs = 0, live = false } = {}) {
  const names = new Set(files.map((f) => f.name));
  const size = (name) => files.find((f) => f.name === name)?.size;
  const media = files.filter((f) => f.name.startsWith("media/")).map((f) => f.name.slice(6));
  const frames = media.filter((f) => /^frame-\d{6,}\.jpg$/.test(f)).sort();
  const previews = previewFrames(media);
  return {
    video: names.has("video.mkv"),
    size: size("video.mkv") ?? size("audio.m4a") ?? 0,
    playMs,
    ready: names.has("media/play.m3u8") && playMs > 0,
    frames: [...frames, ...previews],
    thumb: previews.at(-1)?.file ?? (live ? frames.at(-1) : frames[0]) ?? (media.includes("thumbnail.jpg") ? "thumbnail.jpg" : undefined),
    avatar: media.includes("avatar.jpg"),
    available: downloads.filter((name) => names.has(name)),
  };
}

// A session of /sessions, as osv described it, with what the recording
// machine has.
export function patchSession(s, d) {
  if (!d) return s;
  if (d.video) s.video = true;
  if (d.size > (s.size ?? 0)) s.size = d.size;
  if (d.playMs > (s.playMs ?? 0)) s.playMs = d.playMs;
  if (d.thumb && !s.thumb) s.thumb = d.thumb;
  if (d.avatar && !s.avatar) s.avatar = "/media/" + s.id + "/avatar.jpg";
  return s;
}

// A LIVE of /sessions (recordings of one room, see lives() in cuts.js) after
// its sources were patched: which of them have video, its length and picture.
export function regroup(group) {
  const sources = group.sources ?? [];
  const videos = sources.filter((s) => s.playMs || (s.video && s.size && s.id !== group.activeId));
  group.videoIds = videos.map((s) => s.id);
  group.video = videos.length > 0;
  if (videos.length) group.quality = videos.at(-1).quality;
  group.size = sources.reduce((n, s) => n + (s.size ?? 0), 0);
  group.ms = sources.reduce((n, s) => n + (s.playMs || s.ms || 0), 0);
  const preview = [...sources].reverse().find((s) => s.thumb);
  if (!group.thumb && preview) Object.assign(group, { thumb: preview.thumb, thumbId: preview.id });
  if (!group.avatar) group.avatar = sources.findLast((s) => s.avatar)?.avatar;
  return group;
}

// The media of /data from osv, with what the recording machine has: its
// playlist, frames and files. busy: that machine is preparing the playlist.
export function patchMedia(data, d, busy = false) {
  if (!d) return data;
  const media = data.media ?? {};
  data.media = {
    ...media,
    ready: !!(media.ready || d.ready),
    interval: d.interval || media.interval || 0,
    frames: d.frames.length ? d.frames : media.frames ?? [],
    busy: !!(media.busy || busy),
  };
  data.available = [...new Set([...(data.available ?? []), ...d.available])];
  return data;
}
