import { randomBytes, randomUUID } from "node:crypto";
import { requestManager } from "./manager.js";
import { localNode, writeNode } from "./node.js";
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
  console.log(`Đã tạo lời mời cho "${name}". Token chỉ hiện một lần.

Trên máy "${name}":
  1. Mở SSH tunnel tới máy này:  ssh -N -L ${port}:127.0.0.1:${port} <máy chính>
  2. Dừng bộ ghi, rồi chạy:       pnpm node:join http://127.0.0.1:${port} ${token}
  3. Chạy lại bộ ghi:             pnpm run recorder

Sửa số kênh dữ liệu và số kênh có hình tối đa trên web máy chính, hoặc: pnpm node:set "${name}" max_jobs=4 max_video=2`);
} else if (command === "join") {
  const name = option("name");
  const [url, token] = args;
  // unix:<socket> when the tunnel forwards the primary's sync.sock.
  if (!(/^https?:\/\/[\w.-]+(:\d+)?\/?$/.test(url ?? "") || /^unix:[^:\s]+\.sock$/.test(url ?? "")) || !(token?.length >= 20))
    fail("Cách dùng: pnpm node:join unix:.recorder/run/osv-sync.sock <token> [--name <tên máy>]\n  hoặc:     pnpm node:join http://127.0.0.1:7451 <token>");
  const node = localNode();
  if (node.role === "primary") fail("Máy này đang là máy chính.");
  await recorderStopped();
  // Import any JSON files of an older build first, as this machine's own data.
  const db = stateDb();
  const primary = url.startsWith("unix:") ? url : url.replace(/\/$/, "");
  const joined = writeNode({ ...node, role: "secondary", primary, token, ...(name ? { name } : {}) });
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
