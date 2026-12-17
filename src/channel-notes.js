import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { dataPath } from "./paths.js";

const defaultFile = dataPath("channel-notes.json");
const maxTags = 12;
const maxTagLength = 32;
const maxNoteLength = 2000;

export function readChannelNotes(file = defaultFile) {
  if (!existsSync(file)) return {};
  const notes = JSON.parse(readFileSync(file, "utf8"));
  return notes && typeof notes === "object" && !Array.isArray(notes) ? notes : {};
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
    const key = tag.toLocaleLowerCase("vi");
    if (!tags.has(key)) tags.set(key, tag);
  }
  if (tags.size > maxTags) throw Error(`Mỗi kênh tối đa ${maxTags} nhãn.`);
  const note = (input?.note ?? "").replace(/\r\n?/g, "\n").trim();
  if (note.length > maxNoteLength)
    throw Error(`Ghi chú tối đa ${maxNoteLength} ký tự.`);
  return { tags: [...tags.values()], note };
}

// An empty label list and note removes the channel entry.
export function saveChannelNote(name, input, file = defaultFile) {
  if (typeof name !== "string" || !/^\w[\w.]{0,63}$/.test(name))
    throw Error("Tên kênh không hợp lệ.");
  const value = normalizeChannelNote(input);
  const notes = Object.assign(Object.create(null), readChannelNotes(file));
  const key = name.toLowerCase();
  if (value.tags.length || value.note) notes[key] = value;
  else delete notes[key];
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const temp = file + "." + process.pid + ".tmp";
  writeFileSync(temp, JSON.stringify(notes, null, 2) + "\n", { mode: 0o600 });
  renameSync(temp, file);
  return notes;
}
