import {
  accessSync,
  constants,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  statfsSync,
  writeFileSync,
} from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const base = fileURLToPath(new URL("../", import.meta.url));
const config = join(base, "storage.local.json");
export const local = join(base, "recordings");
const volumes = "/Volumes";
const diskPath = (name) => join(volumes, name, "LiveRecorder", "recordings");
const mounted = (name) => {
  try {
    const path = join(volumes, name);
    return (
      name &&
      !name.startsWith(".") &&
      !name.includes("/") &&
      lstatSync(path).isDirectory() &&
      statSync(path).dev !== statSync(volumes).dev
    );
  } catch {
    return false;
  }
};
function settings() {
  if (!existsSync(config)) return { disk: "", history: [] };
  return JSON.parse(readFileSync(config, "utf8"));
}
function destination(disk) {
  if (!disk) return local;
  if (!mounted(disk))
    throw Error("Ổ lưu trữ chưa kết nối. Hãy gắn ổ hoặc chọn nơi lưu khác.");
  const root = diskPath(disk);
  for (const folder of [join(volumes, disk, "LiveRecorder"), root]) {
    if (!existsSync(folder)) mkdirSync(folder, { mode: 0o700 });
    if (!lstatSync(folder).isDirectory())
      throw Error("Thư mục lưu không hợp lệ");
  }
  return root;
}
export function recordingRoot(disk = settings().disk) {
  const root = destination(disk);
  if (!disk) mkdirSync(root, { recursive: true, mode: 0o700 });
  accessSync(root, constants.W_OK);
  return root;
}
export function configure(disk) {
  const cfg = settings();
  recordingRoot(disk);
  const history = [...new Set([...cfg.history, disk].filter(Boolean))];
  writeFileSync(config + ".tmp", JSON.stringify({ disk, history }, null, 2), {
    mode: 0o600,
  });
  renameSync(config + ".tmp", config);
}
export function storage() {
  const { disk, history } = settings();
  const disks = existsSync(volumes)
    ? readdirSync(volumes)
        .filter(mounted)
        .filter((d) => {
          try {
            accessSync(join(volumes, d), constants.W_OK);
            return true;
          } catch {
            return false;
          }
        })
    : [];
  const options = [...new Set(["", ...disks, ...history])].map((name) => {
    const path = name ? diskPath(name) : local;
    try {
      if (name && !mounted(name)) throw Error();
      const target = existsSync(path) ? path : join(volumes, name);
      accessSync(target, constants.W_OK);
      const { bavail, bsize } = statfsSync(target);
      return { name, path, free: bavail * bsize, online: true };
    } catch {
      return { name, path, online: false };
    }
  });
  return { disk, options };
}
export function indexSessions() {
  const map = new Map();
  const { history } = settings();
  for (const disk of ["", ...history]) {
    if (disk && !mounted(disk)) continue;
    const path = disk ? diskPath(disk) : local;
    try {
      if (!lstatSync(path).isDirectory()) continue;
      for (const d of readdirSync(path, { withFileTypes: true })) {
        if (
          !d.isDirectory() ||
          !/^\w[\w.]*-\d{4}-\d\d-\d\dT[\d.-]+Z-\w{6}$/.test(d.name)
        )
          continue;
        const dir = join(path, d.name);
        if (!map.has(d.name)) map.set(d.name, { dir, disk });
      }
    } catch {}
  }
  return map;
}
