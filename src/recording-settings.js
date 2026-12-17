import { parseInterval, parseQuality } from "./media.js";
import { parsePreviewMinutes } from "./previews.js";
import { change, exportLegacy, stateDb } from "./shared-state.js";
import { channelSettings, localSetting, namePattern, setLocalSetting } from "./db/state.js";

function normalize(input, defaults = false) {
  if (typeof input?.quality !== "string") throw Error("Thiếu chế độ ghi.");
  const quality = parseQuality(input.quality);
  const adaptive = ["best", "hd", "sd"].includes(quality) && input.adaptive === true;
  const config = { quality, adaptive };
  if (defaults || !["none", "audio"].includes(quality))
    config.interval = parseInterval(input.interval);
  if (defaults || quality === "none")
    config.previewMinutes = parsePreviewMinutes(input.previewMinutes);
  // A channel's machine: a node id, or "auto"/null to choose by load.
  if (!defaults && "node" in input) {
    if (input.node != null && (typeof input.node !== "string" || !/^[\w-]{1,64}$/.test(input.node)))
      throw Error("Máy không hợp lệ.");
    config.node = input.node && input.node !== "auto" ? input.node : null;
  }
  if (defaults) {
    if (!Number.isInteger(input.minutes) || input.minutes < 1 || input.minutes > 999)
      throw Error("Độ dài đoạn phải từ 1 đến 999 phút.");
    config.minutes = input.minutes;
  }
  return config;
}

// Defaults belong to this machine; per-channel settings are shared.
export function readRecordingSettings(db = stateDb()) {
  return { defaults: localSetting(db, "defaults") ?? null, channels: channelSettings(db) };
}

// Only persist reusable options. A new job always gets fresh timing and storage.
export function saveRecordingSettings({ defaults, channels = {} }, missingOnly = false, db = stateDb()) {
  const settings = readRecordingSettings(db);
  db.transaction(() => {
    if (defaults && (!missingOnly || !settings.defaults)) {
      settings.defaults = normalize(defaults, true);
      setLocalSetting(db, "defaults", settings.defaults);
    }
    for (const [name, value] of Object.entries(channels)) {
      if (!namePattern.test(name)) throw Error("Tên kênh không hợp lệ.");
      const key = name.toLowerCase();
      if (missingOnly && Object.hasOwn(settings.channels, key)) continue;
      const config = normalize(value);
      // Without a node in the request the saved machine stays.
      if (!("node" in config) && settings.channels[key]?.node) config.node = settings.channels[key].node;
      const saved = { ...config };
      if (!saved.node) delete saved.node;
      if (JSON.stringify(saved) === JSON.stringify(settings.channels[key])) continue;
      change("setting", key, "set", config, { db });
      settings.channels[key] = saved;
    }
  });
  exportLegacy(db);
  return settings;
}
