import { appendFileSync, mkdirSync } from "node:fs";
import { dataDir, dataPath } from "./paths.js";

// Operational events of this machine: checks, recordings, plan moves, errors.
// One JSON line each; the line number is the event's seq in events.sqlite.
export const systemFile = () => dataPath("system-events.jsonl");

export function systemEvent(type, { channel, folder, ...data } = {}) {
  const row = { at: new Date().toISOString(), type };
  if (channel) row.channel = String(channel).toLowerCase();
  if (folder) row.folder = folder;
  if (Object.keys(data).length) row.data = data;
  try {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    // One short append per event, so the recorder and web can both write.
    appendFileSync(systemFile(), JSON.stringify(row) + "\n", { mode: 0o600 });
  } catch {
    // Logging must never stop a recording.
  }
}
