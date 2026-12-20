import { randomBytes, randomUUID } from "node:crypto";
import { requestManager } from "./manager.js";
import { localNode, writeNode } from "./node.js";
import { dataPath } from "./paths.js";
import { resolve } from "node:path";
import { bumpRev, enqueue, getMeta, nodes, setMeta, snapshotOps } from "./db/state.js";
import { change, stateDb } from "./shared-state.js";
import { hashToken } from "./sync/server.js";

// pnpm node:invite <name> | node:join <url> <token> [--name <name>] |
// node:list | node:set <name|id> max_jobs=12 max_video=4 video_priority=1 label=FD color=teal | node:revoke <name|id>
const [command, ...args] = process.argv.slice(2);
const fail = (message) => {
  console.error(message);
  process.exit(1);
};
const option = (name) => {
  const i = args.indexOf("--" + name);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
async function recorderStopped() {
  const running = await requestManager("list");
  if (!running.unavailable) fail("Bộ ghi đang chạy. Dừng bộ ghi (Ctrl+C) rồi chạy lại lệnh này.");
}
function find(db, who) {
  const match = nodes(db).filter((n) => n.id === who || n.name.toLowerCase() === String(who).toLowerCase());
  if (match.length !== 1) fail(match.length ? "Có nhiều máy trùng tên, hãy dùng mã máy." : "Không tìm thấy máy " + who);
  return match[0];
}
const port = Number(process.env.LIVE_RECORDER_SYNC_PORT) || 7451;

if (command === "invite") {
  const selfName = option("self");
  const name = args.join(" ").trim();
  if (!name) fail("Cách dùng: pnpm node:invite <tên máy>");
  let node = localNode();
  if (node.role === "secondary") fail("Máy này là máy phụ. Chỉ máy chính mời được máy khác.");
  const db = stateDb();
  if (node.role === "standalone") {
    await recorderStopped();
    node = writeNode({ ...node, role: "primary", name: selfName ?? node.name });
    console.log(`Máy này (${node.name}) trở thành máy chính.`);
  }
  const token = randomBytes(32).toString("base64url");
  db.transaction(() => {
    // The primary is a machine that takes recordings too.
    if (!db.get("SELECT 1 FROM nodes WHERE id = ?", node.id))
      db.run("INSERT INTO nodes (id, name, role, max_jobs, max_video, rev) VALUES (?, ?, 'primary', 4, 2, ?)",
        node.id, node.name, bumpRev(db));
    // rev 0: an invitation is not shared until the machine says hello.
    db.run("INSERT INTO nodes (id, name, role, token_hash, max_jobs, max_video, rev) VALUES (?, ?, 'secondary', ?, 4, 2, 0)",
      "pending-" + randomUUID(), name, hashToken(token));
  });
  const sync = node.syncSocket ? resolve(node.syncSocket) : dataPath("sync.sock");
  console.log(`Đã tạo lời mời cho "${name}". Token chỉ hiện một lần.

Trên máy "${name}" (cần SSH tới máy này bằng khóa, không hỏi mật khẩu):
  1. Dừng bộ ghi, rồi chạy:  pnpm node:join ssh://<tên-máy-chính>${sync} ${token}
  2. Chạy lại bộ ghi:        pnpm run recorder
Bộ ghi tự giữ SSH tunnel tới socket đồng bộ của máy này, không mở cổng nào.
Nếu máy này tắt AllowStreamLocalForwarding, thêm --tcp-port ${port} để dùng cổng TCP ngẫu nhiên ở máy kia.

Sửa số kênh dữ liệu và số kênh có hình tối đa trên web máy chính, hoặc: pnpm node:set "${name}" max_jobs=4 max_video=2`);
} else if (command === "join") {
  const name = option("name");
  const tcpPort = option("tcp-port");
  const [url, token] = args;
  // ssh://[user@]host[:port]/abs/sync.sock: the recorder holds the tunnel itself.
  const ssh = url?.match(/^ssh:\/\/(?:([\w.-]+)@)?([\w.-]+)(?::(\d+))?(\/[^\s:]+\.sock)$/);
  // unix:<socket> when the tunnel forwards the primary's sync.sock.
  if (!(ssh || /^https?:\/\/[\w.-]+(:\d+)?\/?$/.test(url ?? "") || /^unix:[^:\s]+\.sock$/.test(url ?? "")) || !(token?.length >= 20))
    fail("Cách dùng: pnpm node:join ssh://osv/home/u/.recorder/sync.sock <token> [--name <tên máy>] [--tcp-port 7451]\n  hoặc:     pnpm node:join unix:<socket> <token>\n  hoặc:     pnpm node:join http://127.0.0.1:7451 <token>");
  if (tcpPort !== undefined && !(Number(tcpPort) > 0 && Number(tcpPort) < 65536)) fail("--tcp-port phải là số cổng.");
  const node = localNode();
  if (node.role === "primary") fail("Máy này đang là máy chính.");
  await recorderStopped();
  // Import any JSON files of an older build first, as this machine's own data.
  const db = stateDb();
  const primary = ssh ? "tunnel:sync" : url.startsWith("unix:") ? url : url.replace(/\/$/, "");
  const tunnels = (node.tunnels ?? []).filter((t) => t.name !== "sync");
  if (ssh) {
    const [, user, host, sshPort, remote] = ssh;
    tunnels.push({ name: "sync", host, ...(user ? { user } : {}), ...(sshPort ? { port: Number(sshPort) } : {}), remote,
      ...(tcpPort ? { remotePort: Number(tcpPort) } : {}), for: ["recorder"] });
  }
  const joined = writeNode({ ...node, role: "secondary", primary, token, tunnels, ...(name ? { name } : {}) });
  db.transaction(() => {
    // Everything this machine had becomes changes to send, so the primary
    // gets it and later pulls cannot overwrite it before it is confirmed.
    if (getMeta(db, "joined") !== url)
      for (const op of snapshotOps(db, joined.id)) enqueue(db, { op_id: randomUUID(), ...op });
    setMeta(db, "joined", url);
    setMeta(db, "synced_rev", 0);
  });
  console.log(`Máy "${joined.name}" (${joined.id}) đã là máy phụ của ${url}.
Chạy lại bộ ghi (pnpm run recorder) để bắt đầu đồng bộ. Các phiên đã ghi sẽ được gửi lên máy chính.`);
} else if (command === "web") {
  // pnpm node:web ssh://osv/home/u/.recorder/api.sock [--host fd=fd.lan] [--tcp-port 7452] | off
  const hosts = {};
  for (let value; (value = option("host")); ) {
    const [name, host] = value.split("=");
    if (!name || !/^[\w.@-]+$/.test(host ?? "") || host.startsWith("-")) fail("--host phải có dạng <tên máy>=<máy SSH>");
    hosts[name] = host;
  }
  const tcpPort = option("tcp-port");
  const [target] = args;
  const node = localNode();
  if (target === "off") {
    const { web, ...rest } = node;
    writeNode(rest);
    console.log("Web trên máy này dùng lại dữ liệu của chính nó. Chạy lại pnpm run web.");
  } else {
    const { parseApi } = await import("./web-config.js");
    try {
      parseApi(target);
    } catch (error) {
      fail(error.message + "\nCách dùng: pnpm node:web ssh://osv/home/u/.recorder/api.sock [--host fd=fd.lan] [--tcp-port 7452] | off");
    }
    writeNode({ ...node, web: { ...(node.web ?? {}), api: target, ...(Object.keys(hosts).length ? { hosts } : {}),
      ...(tcpPort ? { apiPort: Number(tcpPort) } : {}) } });
    console.log(`Web trên máy này lấy dữ liệu từ ${target}. Chạy lại pnpm run web.
Ảnh, video và nhật ký LIVE của từng máy đi qua SSH tới máy đó (mặc định dùng tên máy làm tên SSH, đổi bằng --host).`);
  }
} else if (command === "list") {
  const db = stateDb();
  const self = localNode();
  console.log(`Máy này: ${self.name} (${self.role}) ${self.id}`);
  for (const n of nodes(db))
    console.log([
      n.id.startsWith("pending-") ? "(chờ)" : n.role === "primary" ? "chính" : "phụ",
      n.name, n.id, "label=" + (n.label ?? "-"), "color=" + (n.color ?? "-"), "max_jobs=" + n.max_jobs, "max_video=" + n.max_video, "video_priority=" + (n.video_priority ?? 1),
      n.revoked_at ? "đã thu hồi" : n.last_seen ? "lần cuối " + new Date(n.last_seen).toLocaleString("vi") : "",
    ].join("  "));
} else if (command === "set") {
  const [who, ...pairs] = args;
  const db = stateDb();
  if (localNode().role !== "primary") fail("Chỉ sửa được trên máy chính.");
  const target = find(db, who);
  const payload = {};
  for (const pair of pairs) {
    const [key, value] = pair.split("=");
    if (key === "max_jobs") payload.max_jobs = Number(value);
    else if (key === "max_video") payload.max_video = Number(value);
    else if (key === "video_priority") payload.video_priority = Number(value);
    else if (key === "name") payload.name = value;
    else if (key === "label") payload.label = value;
    else if (key === "color") payload.color = value;
    else fail("Chỉ sửa được max_jobs, max_video, video_priority, name, label và color.");
  }
  change("node", target.id, "set", payload, { db });
  console.log("Đã lưu.");
} else if (command === "revoke") {
  const db = stateDb();
  if (localNode().role !== "primary") fail("Chỉ thu hồi được trên máy chính.");
  const target = find(db, args.join(" "));
  if (target.role === "primary") fail("Không thu hồi được máy chính.");
  db.transaction(() => db.run("UPDATE nodes SET revoked_at = ?, token_hash = NULL, rev = ? WHERE id = ?",
    Date.now(), bumpRev(db), target.id));
  console.log(`Đã thu hồi ${target.name}. Lịch của máy này sẽ chuyển sang máy khác.`);
} else {
  fail("Lệnh: invite, join, list, set, revoke");
}
