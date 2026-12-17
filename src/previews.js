import { join } from "node:path";
import { saveImage } from "./image.js";

export function parsePreviewMinutes(value = "10") {
  if (!/^\d+$/.test(value) || Number(value) > 1440)
    throw Error("Khoảng lưu ảnh phải là số phút nguyên từ 0 đến 1440");
  return Number(value);
}

export function previewFrames(entries) {
  return entries.filter(file => /^preview-\d{12}\.jpg$/.test(file)).sort()
    .map(file => ({ file, ms: Number(file.slice(8, -4)) }));
}

// The CDN may keep serving an old image indefinitely. Refresh room metadata
// for this exact room and commit its URI only after the JPEG is on disk.
// The first image comes from one frame of the stream (falling back to the
// cover); later ones only use the room preview, so the stream is opened once.
export function watchPreviews({ dir, info, refresh, minutes, started, signal, stream, save = saveImage }) {
  if (!minutes || signal.aborted) return;
  let last, busy = false, first = true;
  async function capture(initial) {
    if (busy || signal.aborted) return;
    busy = true;
    try {
      const result = initial ?? await refresh();
      const room = result?.data ?? result;
      if (signal.aborted || (room?.status != null && room.status !== 2)) return;
      const image = room?.square_cover_img;
      const urls = (image?.url_list ?? []).filter(url => /^https:\/\//i.test(url));
      const key = urls.length ? image.uri || new URL(urls[0]).pathname : undefined;
      // Mark the cover seen even when the stream frame wins, so a stale CDN
      // image never replaces the fresher first frame.
      const sources = first ? [stream, ...urls].filter(Boolean) : last === key ? [] : urls;
      first = false;
      if (!sources.length) return;
      const ms = Math.max(0, Date.now() - started);
      const file = "preview-" + String(ms).padStart(12, "0") + ".jpg";
      if (await save(join(dir, "media"), file, sources, signal)) last = key;
      else if (!signal.aborted) console.warn("Không tải được ảnh xem trước LIVE.");
    } catch {
      if (!signal.aborted) console.warn("Không cập nhật được ảnh xem trước LIVE.");
    } finally {
      busy = false;
    }
  }
  const timer = setInterval(() => capture(), minutes * 60000);
  signal.addEventListener("abort", () => clearInterval(timer), { once: true });
  return capture(info);
}
