import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { parseInterval, parseQuality } from "./media.js";
import { parsePreviewMinutes } from "./previews.js";
import { dataDir, dataPath } from "./paths.js";

const file = dataPath("recording-settings.json");

function normalize(input, defaults = false) {
  if (typeof input?.quality !== "string") throw Error("Thiếu chế độ ghi.");
  const quality = parseQuality(input.quality);
  const adaptive = ["best", "hd", "sd"].includes(quality) && input.adaptive === true;
  const config = { quality, adaptive };
  if (defaults || !["none", "audio"].includes(quality))
    config.interval = parseInterval(input.interval);
  if (defaults || quality === "none")
    config.previewMinutes = parsePreviewMinutes(input.previewMinutes);
  if (defaults) {
    if (!Number.isInteger(input.minutes) || input.minutes < 1 || input.minutes > 999)
      throw Error("Độ dài đoạn phải từ 1 đến 999 phút.");
    config.minutes = input.minutes;
  }
  return config;
}

export function readRecordingSettings() {
  if (!existsSync(file)) return { defaults: null, channels: {} };
  return JSON.parse(readFileSync(file, "utf8"));
}

// Only persist reusable options. A new job always gets fresh timing and storage.
export function saveRecordingSettings({ defaults, channels = {} }, missingOnly = false) {
  const settings = readRecordingSettings();
  settings.channels = Object.assign(Object.create(null), settings.channels);
  let changed = false;
  if (defaults && (!missingOnly || !settings.defaults)) {
    settings.defaults = normalize(defaults, true);
    changed = true;
  }
  for (const [name, value] of Object.entries(channels)) {
    if (!/^\w[\w.]{0,63}$/.test(name)) throw Error("Tên kênh không hợp lệ.");
    const key = name.toLowerCase();
    if (missingOnly && Object.hasOwn(settings.channels, key)) continue;
    settings.channels[key] = normalize(value);
    changed = true;
  }
  if (changed) {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    const temp = file + "." + process.pid + ".tmp";
    writeFileSync(temp, JSON.stringify(settings, null, 2) + "\n", { mode: 0o600 });
    renameSync(temp, file);
  }
  return settings;
}
