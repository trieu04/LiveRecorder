import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { dataPath } from "./paths.js";

const defaultFile = dataPath("saved-channels.json");
const maxChannels = 500;
const pattern = /^\w[\w.]{0,63}$/;

// Null means the list was never saved here, so the browser may import its own.
export function readSavedChannels(file = defaultFile) {
  if (!existsSync(file)) return null;
  let list;
  try {
    list = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return [];
  }
  return Array.isArray(list) ? list.filter((name) => typeof name === "string" && pattern.test(name)) : [];
}

export function updateSavedChannels({ add = [], remove = [] } = {}, file = defaultFile) {
  if (!Array.isArray(add) || !Array.isArray(remove)) throw Error("Danh sách kênh không hợp lệ.");
  for (const name of [...add, ...remove])
    if (typeof name !== "string" || !pattern.test(name)) throw Error("Tên kênh không hợp lệ.");
  const saved = new Set(readSavedChannels(file));
  for (const name of add) saved.add(name.toLowerCase());
  for (const name of remove) saved.delete(name.toLowerCase());
  if (saved.size > maxChannels) throw Error(`Tối đa ${maxChannels} kênh đã lưu.`);
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const temp = file + "." + process.pid + ".tmp";
  writeFileSync(temp, JSON.stringify([...saved]) + "\n", { mode: 0o600 });
  renameSync(temp, file);
  return [...saved];
}
