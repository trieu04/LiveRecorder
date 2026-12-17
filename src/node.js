import { randomUUID } from "node:crypto";
import { existsSync, linkSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { dirname } from "node:path";
import { dataPath } from "./paths.js";

const roles = ["standalone", "primary", "secondary"];
const cache = new Map();

function read(file) {
  const node = JSON.parse(readFileSync(file, "utf8"));
  if (typeof node?.id !== "string" || !node.id) throw Error("node.json thiếu id");
  node.role ??= "standalone";
  if (!roles.includes(node.role)) throw Error("node.json có role không hợp lệ");
  node.name ||= hostname();
  return node;
}

// Identity of this machine. Without node.json the machine runs standalone;
// the file is created once so the ID stays stable across restarts.
export function localNode(file = dataPath("node.json")) {
  if (cache.has(file)) return cache.get(file);
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    const temp = file + "." + process.pid + ".tmp";
    const node = { id: randomUUID(), name: hostname(), role: "standalone" };
    writeFileSync(temp, JSON.stringify(node, null, 2) + "\n", { mode: 0o600 });
    try {
      // link fails if web and recorder race; both then read the winner.
      linkSync(temp, file);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    } finally {
      unlinkSync(temp);
    }
  }
  const node = read(file);
  cache.set(file, node);
  return node;
}

// Only the node:* commands change the role, while the recorder is stopped.
export function writeNode(node, file = dataPath("node.json")) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const temp = file + "." + process.pid + ".tmp";
  writeFileSync(temp, JSON.stringify(node, null, 2) + "\n", { mode: 0o600 });
  renameSync(temp, file);
  cache.delete(file);
  return localNode(file);
}
