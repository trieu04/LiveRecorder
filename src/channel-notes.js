import { change, exportLegacy, stateDb } from "./shared-state.js";
import { channelNote, channelNotes, maxTagLength, maxTags, namePattern, tagKey } from "./db/state.js";

const maxNoteLength = 2000;

export function readChannelNotes(db = stateDb()) {
  return channelNotes(db);
}

export function normalizeChannelNote(input) {
  if (!Array.isArray(input?.tags ?? [])) throw Error("Nhãn không hợp lệ.");
  if (typeof (input?.note ?? "") !== "string") throw Error("Ghi chú không hợp lệ.");
  const tags = new Map();
  for (const value of input?.tags ?? []) {
    if (typeof value !== "string") throw Error("Nhãn không hợp lệ.");
    const tag = value.replace(/\s+/g, " ").trim();
    if (!tag) continue;
    if (tag.length > maxTagLength)
      throw Error(`Mỗi nhãn tối đa ${maxTagLength} ký tự.`);
    const key = tagKey(tag);
    if (!tags.has(key)) tags.set(key, tag);
  }
  if (tags.size > maxTags) throw Error(`Mỗi kênh tối đa ${maxTags} nhãn.`);
  const note = (input?.note ?? "").replace(/\r\n?/g, "\n").trim();
  if (note.length > maxNoteLength)
    throw Error(`Ghi chú tối đa ${maxNoteLength} ký tự.`);
  return { tags: [...tags.values()], note };
}

// The page sends the whole label list and note; only the differences become
// changes, so two machines editing different labels both keep theirs.
export function saveChannelNote(name, input, db = stateDb()) {
  if (typeof name !== "string" || !namePattern.test(name))
    throw Error("Tên kênh không hợp lệ.");
  const value = normalizeChannelNote(input);
  const key = name.toLowerCase();
  db.transaction(() => {
    const current = channelNote(db, key);
    const wanted = new Set(value.tags.map(tagKey));
    for (const label of current.tags)
      if (!wanted.has(tagKey(label))) change("tag", key, "remove", { tag: tagKey(label) }, { db });
    const at = Date.now();
    value.tags.forEach((label, i) => {
      if (!current.tags.includes(label)) change("tag", key, "add", { label, at: at + i }, { db });
    });
    if (value.note !== current.note)
      change("channel", key, "set", { note: value.note, prevNote: current.note }, { db });
  });
  exportLegacy(db);
  return channelNotes(db);
}
