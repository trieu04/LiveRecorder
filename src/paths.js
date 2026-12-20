import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Code and static assets always come from the project folder.
export const base = fileURLToPath(new URL("../", import.meta.url));
// Data (.recorder/, recordings/, storage.local.json) can live elsewhere, so
// two instances can run side by side on one machine.
export const home = resolve(process.env.LIVE_RECORDER_HOME || base);
export const dataDir = join(home, ".recorder");

export function dataPath(...parts) {
  return join(dataDir, ...parts);
}

// macOS limits Unix socket paths to 104 bytes, so prefer the shorter form.
export function shortPath(full) {
  const short = relative(process.cwd(), full);
  return short && short.length < full.length ? short : full;
}
export function socketPath(name = "control.sock") {
  return shortPath(dataPath(name));
}
