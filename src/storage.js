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
import { lstat, readdir } from "node:fs/promises";
import { join } from "node:path";
import { dataPath, home } from "./paths.js";

const config = join(home, "storage.local.json");
export const local = join(home, "recordings");
const volumes = "/Volumes";
const defaultFolder = "ProgramData/LiveRecorder";
// The first folder is active. Older folders stay visible in the library.
function folders(cfg, disk) {
  return Object.hasOwn(cfg.folders ?? {}, disk)
    ? cfg.folders[disk]
    : [defaultFolder, "LiveRecorder"];
}
function parts(folder) {
  const names = folder.trim().split("/");
  if (
    names.some((name) =>
      !name.trim() || name === "." || name === ".." || /[\\\x00-\x1f]/.test(name)
    )
  )
    throw Error("Nhập đường dẫn tương đối trên ổ, không dùng / ở đầu, . hoặc ..");
  return [...names, "recordings"];
}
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
function destination(disk, folder, create = false) {
  if (!disk) return local;
  if (!mounted(disk))
    throw Error("Ổ lưu trữ chưa kết nối. Hãy gắn ổ hoặc chọn nơi lưu khác.");
  let root = join(volumes, disk);
  for (const part of parts(folder)) {
    root = join(root, part);
    if (create && !existsSync(root)) mkdirSync(root, { mode: 0o700 });
    if (!lstatSync(root).isDirectory())
      throw Error("Thư mục lưu không hợp lệ");
  }
  return root;
}
export function currentDisk() {
  return settings().disk ?? "";
}
export function recordingRoot(disk = settings().disk, folder) {
  const root = destination(disk, folder ?? folders(settings(), disk)[0], true);
  if (!disk) mkdirSync(root, { recursive: true, mode: 0o700 });
  accessSync(root, constants.W_OK);
  return root;
}
export function configure(disk, folder) {
  const cfg = settings();
  const previous = folders(cfg, disk);
  const active = folder?.trim() ?? previous[0];
  recordingRoot(disk, active);
  if (disk) {
    cfg.folders ??= {};
    cfg.folders[disk] = [...new Set([active, ...previous])];
  }
  const history = [...new Set([...cfg.history, disk].filter(Boolean))];
  writeFileSync(
    config + ".tmp",
    JSON.stringify({ ...cfg, disk, history }, null, 2),
    { mode: 0o600 },
  );
  renameSync(config + ".tmp", config);
}
export function storage() {
  const cfg = settings();
  const { disk, history } = cfg;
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
    const folder = name ? folders(cfg, name)[0] : "";
    const path = name ? join(volumes, name, folder, "recordings") : local;
    try {
      if (name && !mounted(name)) throw Error();
      const target = name ? join(volumes, name) : home;
      accessSync(target, constants.W_OK);
      const { bavail, bsize } = statfsSync(target);
      return { name, folder, path, free: bavail * bsize, online: true };
    } catch {
      return { name, folder, path, online: false };
    }
  });
  return { disk, options };
}
export function indexSessions() {
  const map = new Map();
  const cfg = settings();
  const { history } = cfg;
  for (const disk of ["", ...history]) {
    if (disk && !mounted(disk)) continue;
    for (const folder of disk ? folders(cfg, disk) : [""]) {
      try {
        const path = destination(disk, folder);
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
  }
  return map;
}

// Primary: sessions other machines sent, in .recorder/archive/<node>/<folder>.
export function archiveSessions() {
  const map = new Map();
  const root = dataPath("archive");
  let machines = [];
  try {
    machines = readdirSync(root, { withFileTypes: true });
  } catch {
    return map;
  }
  for (const machine of machines) {
    if (!machine.isDirectory()) continue;
    for (const d of readdirSync(join(root, machine.name), { withFileTypes: true }))
      if (d.isDirectory() && /^\w[\w.]*-\d{4}-\d\d-\d\dT[\d.-]+Z-\w{6}$/.test(d.name) && !map.has(d.name))
        map.set(d.name, { dir: join(root, machine.name, d.name), disk: "archive", node: machine.name });
  }
  return map;
}

export async function recordingBytes(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  let total = 0;
  // Bound concurrent stats for long recordings with thousands of HLS segments.
  for (let i = 0; i < entries.length; i += 32) {
    const sizes = await Promise.all(entries.slice(i, i + 32).map(async (entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return recordingBytes(path);
      if (!entry.isFile()) return 0;
      const info = await lstat(path).catch(() => null);
      return info?.isFile() ? info.size : 0;
    }));
    total += sizes.reduce((sum, size) => sum + size, 0);
  }
  return total;
}
