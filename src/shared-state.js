import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { localNode } from "./node.js";
import { dataDir, dataPath } from "./paths.js";
import * as S from "./db/state.js";
import { systemEvent } from "./system-events.js";

// state.sqlite for this process. Web and recorder both open it (WAL).
let shared = null;
let exporting = true;

export function stateDb() {
  if (!shared) {
    shared = S.openState();
    importLegacy(shared, localNode());
  }
  return shared;
}

// Tests run on an in-memory database and never touch the legacy files.
export function useStateDb(db) {
  shared = db;
  exporting = false;
}

function context(node) {
  return { authority: node.role !== "secondary", self: node.id, from: node.id, log: systemEvent };
}

// One edit from this machine. A secondary applies it at once and queues it for
// the primary; the primary or a standalone machine gives it a new rev.
export function change(entity, key, op, payload = {}, { db = stateDb(), node = localNode() } = {}) {
  const result = db.transaction(() => {
    const result = S.applyOp(db, { entity, key, op, payload }, context(node));
    if (node.role === "secondary" && !result.rejected && result.rows?.length)
      S.enqueue(db, { op_id: randomUUID(), entity, key: String(key).toLowerCase(), op, payload });
    return result;
  });
  if (result.rejected) {
    const error = Error(result.rejected);
    error.rows = result.rows;
    throw error;
  }
  // Inside a caller's transaction the caller exports once it commits.
  if (!db.depth) exportLegacy(db);
  return result;
}

// An edit with no local row to change (deleting a session): only a secondary
// has somewhere to send it.
export function queue(entity, key, op, payload = {}, { db = stateDb(), node = localNode() } = {}) {
  if (node.role === "secondary") S.enqueue(db, { op_id: randomUUID(), entity, key, op, payload });
}

function readJson(name) {
  const file = dataPath(name);
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
}

// First run with state.sqlite: copy the JSON files of earlier versions once.
// Afterwards those files are only written, so an older build still runs.
export function importLegacy(db, node, read = readJson) {
  if (S.getMeta(db, "legacy_imported")) return;
  db.transaction(() => {
    if (S.getMeta(db, "legacy_imported")) return;
    const ctx = () => ({ ...context(node), log: undefined });
    const apply = (entity, key, op, payload) => {
      try {
        const result = S.applyOp(db, { entity, key, op, payload }, ctx());
        if (node.role === "secondary" && !result.rejected && result.rows?.length)
          S.enqueue(db, { op_id: randomUUID(), entity, key: key.toLowerCase(), op, payload });
      } catch {
        // Skip one bad entry rather than the whole import.
      }
    };
    const start = Date.now();
    const saved = read("saved-channels.json");
    if (Array.isArray(saved)) {
      saved.forEach((name, i) => typeof name === "string" && apply("channel", name, "set", { saved: true, at: start + i }));
      S.setMeta(db, "saved_list", 1);
    }
    const notes = read("channel-notes.json");
    if (notes && typeof notes === "object")
      for (const [name, value] of Object.entries(notes)) {
        (Array.isArray(value?.tags) ? value.tags : []).forEach((label, i) =>
          apply("tag", name, "add", { label, at: start + i }));
        if (typeof value?.note === "string" && value.note) apply("channel", name, "set", { note: value.note });
      }
    const settings = read("recording-settings.json");
    if (settings?.defaults) S.setLocalSetting(db, "defaults", settings.defaults);
    for (const [name, value] of Object.entries(settings?.channels ?? {}))
      if (value?.quality) apply("setting", name, "set", value);
    const checks = read("checks.json");
    if (checks) S.setLocalSetting(db, "checks", checks);
    const plans = read("plans.json");
    for (const config of Array.isArray(plans) ? plans : []) {
      if (typeof config?.name !== "string") continue;
      apply("plan", config.name, "create", { ...config, home: node.id, owner: node.id });
      S.setRuntime(db, config.name.toLowerCase(), {
        status: "waiting", lastCheck: config.lastCheck, disk: config.disk, folder: config.folder,
      });
    }
    S.setMeta(db, "legacy_imported", Date.now());
  });
}

function write(name, value) {
  const file = dataPath(name);
  const temp = file + "." + process.pid + ".tmp";
  writeFileSync(temp, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
  renameSync(temp, file);
}

// Keep the old files current so going back to an earlier build loses nothing.
export function exportLegacy(db = stateDb(), node = localNode()) {
  if (!exporting || db !== shared) return;
  try {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    write("saved-channels.json", S.savedChannels(db));
    write("channel-notes.json", S.channelNotes(db));
    write("recording-settings.json", {
      defaults: S.localSetting(db, "defaults") ?? null,
      channels: S.channelSettings(db),
    });
    const checks = S.localSetting(db, "checks");
    if (checks) write("checks.json", checks);
    write("plans.json", S.plans(db, node.id).map(({ home, owner, ...config }) => config));
  } catch {
    // The database is the source of truth; the copies are a convenience.
  }
}
