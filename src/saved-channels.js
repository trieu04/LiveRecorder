import { change, exportLegacy, stateDb } from "./shared-state.js";
import { getMeta, namePattern, pinnedChannels, savedChannels, setMeta } from "./db/state.js";

const maxChannels = 500;

function names(list) {
  if (!Array.isArray(list)) throw Error("Danh sách kênh không hợp lệ.");
  for (const name of list)
    if (typeof name !== "string" || !namePattern.test(name)) throw Error("Tên kênh không hợp lệ.");
  return [...new Set(list.map((name) => name.toLowerCase()))];
}

// Null means the list was never saved here, so the browser may import its own.
export function readSavedChannels(db = stateDb()) {
  const list = savedChannels(db);
  // Channels synced from another machine count as a saved list too.
  return list.length || getMeta(db, "saved_list") ? list : null;
}

export function updateSavedChannels({ add = [], remove = [] } = {}, db = stateDb()) {
  const adding = names(add);
  const removing = names(remove);
  const current = new Set(savedChannels(db));
  const after = new Set(current);
  for (const name of adding) after.add(name);
  for (const name of removing) after.delete(name);
  if (after.size > maxChannels && after.size > current.size) throw Error(`Tối đa ${maxChannels} kênh đã lưu.`);
  db.transaction(() => {
    const at = Date.now();
    adding.forEach((name, i) => {
      if (!current.has(name) && after.has(name)) change("channel", name, "set", { saved: true, at: at + i }, { db });
    });
    for (const name of removing)
      if (current.has(name)) change("channel", name, "set", { saved: false }, { db });
    setMeta(db, "saved_list", 1);
  });
  exportLegacy(db);
  return savedChannels(db);
}

// Pins used to live in each browser's localStorage; the first page load moves them.
export function readPinnedChannels(db = stateDb()) {
  return pinnedChannels(db);
}

export function updatePinnedChannels({ add = [], remove = [] } = {}, db = stateDb()) {
  const adding = names(add);
  const removing = names(remove);
  const current = new Set(pinnedChannels(db));
  db.transaction(() => {
    const at = Date.now();
    adding.forEach((name, i) => {
      if (!current.has(name)) change("channel", name, "set", { pinned: true, at: at + i }, { db });
    });
    for (const name of removing)
      if (current.has(name)) change("channel", name, "set", { pinned: false }, { db });
  });
  return pinnedChannels(db);
}
