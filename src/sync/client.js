import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { open, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { applyChanges, confirm, getMeta, outbox, outboxSize } from "../db/state.js";
import { constants, createZstdCompress } from "node:zlib";
import { PACKED, RAW } from "../interactions.js";
import { indexSessions } from "../storage.js";
import { systemEvent, systemFile } from "../system-events.js";
import { blobPath, saveBlob, sessionFiles } from "./server.js";
import { PROTOCOL, timing } from "./timing.js";
import { joinUrl, unixFetch } from "../unix-fetch.js";

const chunkBytes = 1 << 20;
const filePaths = Object.entries(sessionFiles);

// Secondary side of the sync. Runs inside the recorder: sends queued edits,
// pulls the primary's changes, reports load and LIVE answers, uploads journals
// and files. Every step is retried; nothing here may stop a recording.
export class SyncClient {
  constructor({ db, events, node, status, onChanges, onCommand }) {
    this.db = db;
    this.events = events;
    this.node = node;
    this.status = status;
    this.onChanges = onChanges;
    this.onCommand = onCommand;
    this.online = false;
    this.ready = false;
    this.lastSync = null;
    this.error = null;
    this.view = { lives: {}, nodes: [] };
    this.nextUpload = 0;
    this.stopped = false;
  }

  async request(path, { method = "GET", body, signal, raw = false, stream } = {}) {
    const response = await unixFetch(joinUrl(this.node.primary, path), {
      method,
      signal,
      headers: {
        authorization: "Bearer " + this.node.token,
        "x-sync-protocol": PROTOCOL,
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: stream ?? (body === undefined ? undefined : JSON.stringify(body)),
      ...(stream ? { duplex: "half" } : {}),
    });
    if (raw && response.ok) return response;
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(Error(data.error || "Máy chính trả lỗi " + response.status), { status: response.status });
    return data;
  }

  start() {
    this.loop();
    this.sendStatus();
    this.statusTimer = setInterval(() => this.sendStatus(), timing.status);
    // An edit made on this machine interrupts the long poll so it goes out now.
    this.watch = setInterval(() => {
      if (this.poll && outboxSize(this.db)) this.poll.abort();
    }, 500);
    return this;
  }

  stop() {
    this.stopped = true;
    clearInterval(this.statusTimer);
    clearInterval(this.watch);
    this.poll?.abort();
  }

  // The recorder is stopping on purpose: one last report without recordings,
  // so the primary does not take them over once this machine goes quiet.
  leave() {
    if (!this.ready || this.stopped) return;
    this.request("/sync/status", {
      method: "POST", signal: AbortSignal.timeout(3000),
      body: { ...this.status(), jobs: [], leaving: true, pending: outboxSize(this.db), version: PROTOCOL },
    }).catch(() => {});
  }

  // Upload soon, e.g. right after a recording ends.
  kick() {
    this.nextUpload = 0;
    this.poll?.abort();
  }

  info() {
    return {
      role: "secondary",
      online: this.online,
      pending: outboxSize(this.db),
      lastSync: this.lastSync,
      error: this.online ? null : this.error,
      primary: this.primaryName ?? null,
    };
  }

  async loop() {
    while (!this.stopped) {
      try {
        if (!this.ready) {
          const hello = await this.request("/sync/hello", {
            method: "POST",
            body: { node_id: this.node.id, name: this.node.name, platform: process.platform, version: PROTOCOL },
          });
          this.ready = true;
          this.primaryName = hello.primary?.name;
          this.skew = hello.now - Date.now();
        }
        await this.pushOps();
        if (Date.now() >= this.nextUpload) {
          // A long backlog (first join) goes in slices so pulls and commands
          // from the primary are not held up behind it.
          const more = await this.upload(Date.now() + timing.uploadSlice);
          this.nextUpload = more ? 0 : Date.now() + timing.events;
        }
        await this.pull();
        this.markOnline();
      } catch (error) {
        if (this.stopped) break;
        this.markOffline(error);
        await sleep(timing.retry);
      }
    }
  }

  markOnline() {
    if (!this.online) {
      console.log("Đã kết nối máy chính" + (this.primaryName ? " " + this.primaryName : ""));
      systemEvent("syncOnline", {});
    }
    this.online = true;
    this.error = null;
    this.lastSync = Date.now();
  }

  markOffline(error) {
    if (this.online || this.error !== error.message) {
      console.warn("Mất kết nối máy chính:", error.message);
      if (this.online) systemEvent("syncOffline", { error: error.message });
    }
    // 401/409: a revoked or reused token needs a new invitation.
    if (error.status === 409) this.ready = false;
    this.online = false;
    this.error = error.message;
  }

  async pushOps() {
    for (;;) {
      const batch = outbox(this.db, 100);
      if (!batch.length) return;
      for (const op of batch)
        if (op.entity === "account" && op.payload.avatar_sha) await this.putBlob(op.payload.avatar_sha);
      const { results } = await this.request("/sync/ops", {
        method: "POST",
        body: { ops: batch.map(({ op_id, entity, key, op, payload }) => ({ op_id, entity, key, op, payload })) },
      });
      for (const result of results) {
        confirm(this.db, result.op_id, result);
        if (result.rejected) {
          console.warn("Máy chính không nhận thay đổi:", result.rejected);
          systemEvent("opRejected", { reason: result.rejected });
        }
      }
      if (results.some((r) => r.rows?.length)) this.onChanges?.();
    }
  }

  async pull() {
    for (;;) {
      const since = Number(getMeta(this.db, "synced_rev") ?? 0);
      const controller = new AbortController();
      this.poll = controller;
      const wait = outboxSize(this.db) || Date.now() >= this.nextUpload ? 0 : timing.pollWait;
      let answer;
      try {
        answer = await this.request(`/sync/poll?since=${since}&wait=${wait}`, { signal: controller.signal });
      } catch (error) {
        if (controller.signal.aborted) return;
        throw error;
      } finally {
        this.poll = null;
      }
      const applied = applyChanges(this.db, answer);
      await this.fetchBlobs(answer.changes?.accounts ?? []);
      if (applied) this.onChanges?.();
      for (const command of answer.commands ?? []) {
        try {
          this.onCommand?.(command);
        } catch (error) {
          systemEvent("commandError", { command: command.type, error: error.message });
        }
      }
      if (!answer.more) return;
    }
  }

  async sendStatus() {
    if (!this.ready || this.stopped) return;
    try {
      this.view = await this.request("/sync/status", {
        method: "POST", body: { ...this.status(), pending: outboxSize(this.db), version: PROTOCOL },
      });
      this.markOnline();
    } catch (error) {
      this.markOffline(error);
    }
  }

  async putBlob(sha) {
    const file = blobPath(sha);
    if (existsSync(file)) await this.request("/sync/blobs/" + sha, { method: "PUT", stream: createReadStream(file) });
  }

  async fetchBlobs(accounts) {
    for (const { avatar_sha: sha } of accounts) {
      if (!sha || existsSync(blobPath(sha))) continue;
      try {
        const response = await this.request("/sync/blobs/" + sha, { raw: true });
        await saveBlob(response.body, sha);
      } catch {
        // The account still works with its name; the photo comes next time.
      }
    }
  }

  // Journals are sent from the JSONL files, not the database, so the primary
  // stores exactly what was recorded. Positions live in events.sqlite.
  // Returns true when stopped at the deadline with more to send.
  async upload(deadline = Infinity) {
    const db = this.events;
    if (!db) return false;
    await this.uploadSystem();
    const pending = db.all(`SELECT id, folder, closed, ingested_bytes, uploaded_bytes, files_dirty FROM recordings
      WHERE node_id = ? AND (uploaded_bytes < ingested_bytes OR (closed = 1 AND files_dirty = 1)) ORDER BY id`, this.node.id);
    if (!pending.length) return false;
    const sessions = indexSessions();
    for (const rec of pending) {
      if (this.stopped) return false;
      if (Date.now() >= deadline) return true;
      const dir = sessions.get(rec.folder)?.dir;
      if (!dir) continue;
      let progressed = false;
      while (rec.uploaded_bytes < rec.ingested_bytes) {
        if (Date.now() >= deadline) return true;
        const text = await readLines(join(dir, "events.jsonl"), rec.uploaded_bytes, rec.ingested_bytes);
        if (!text) break;
        const { size, closed } = await this.request("/sync/events", {
          method: "POST", body: { folder: rec.folder, from: rec.uploaded_bytes, text },
        });
        rec.uploaded_bytes = closed ? rec.ingested_bytes : size;
        db.run("UPDATE recordings SET uploaded_bytes = ? WHERE id = ?", rec.uploaded_bytes, rec.id);
        progressed = true;
      }
      // An old session finished before this machine joined: its files go too.
      if (progressed && rec.closed && rec.uploaded_bytes >= rec.ingested_bytes) rec.files_dirty = 1;
      if (rec.closed && rec.files_dirty && rec.uploaded_bytes >= rec.ingested_bytes) {
        for (const [name, relative] of filePaths) {
          const file = join(dir, relative);
          let stream = existsSync(file) ? createReadStream(file) : null;
          // An older session not packed yet: pack while sending, and leave the
          // files on this machine as they are.
          if (!stream && name === PACKED && existsSync(join(dir, RAW)))
            stream = createReadStream(join(dir, RAW)).pipe(createZstdCompress({ params: { [constants.ZSTD_c_compressionLevel]: 3 } }));
          if (!stream) continue;
          await this.request(`/sync/files/${encodeURIComponent(rec.folder)}/${encodeURIComponent(name)}`, {
            method: "PUT", stream,
          });
        }
        await this.request("/sync/events", {
          method: "POST", body: { folder: rec.folder, from: rec.uploaded_bytes, text: "", close: true },
        });
        db.run("UPDATE recordings SET files_dirty = 0 WHERE id = ?", rec.id);
      }
    }
    return false;
  }

  async uploadSystem() {
    const db = this.events;
    const file = systemFile();
    const size = (await stat(file).catch(() => null))?.size ?? 0;
    const row = db.get("SELECT uploaded_bytes FROM system_files WHERE node_id = ?", this.node.id);
    let from = row?.uploaded_bytes ?? 0;
    if (from > size) from = 0;
    while (from < size) {
      const text = await readLines(file, from, size);
      if (!text) return;
      ({ size: from } = await this.request("/sync/events", { method: "POST", body: { file: "system", from, text } }));
      db.run(`INSERT INTO system_files (node_id, uploaded_bytes) VALUES (?, ?)
        ON CONFLICT (node_id) DO UPDATE SET uploaded_bytes = excluded.uploaded_bytes`, this.node.id, from);
    }
  }
}

// Up to 1 MB of complete lines from [from, to).
async function readLines(file, from, to) {
  const length = Math.min(chunkBytes, to - from);
  if (length <= 0) return "";
  const handle = await open(file, "r");
  try {
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, from);
    let end = buffer.subarray(0, bytesRead).lastIndexOf(10);
    // A single line longer than the chunk: send it whole.
    if (end < 0) {
      const whole = Buffer.alloc(to - from);
      await handle.read(whole, 0, whole.length, from);
      end = whole.indexOf(10);
      return end < 0 ? "" : whole.toString("utf8", 0, end + 1);
    }
    return buffer.toString("utf8", 0, end + 1);
  } finally {
    await handle.close();
  }
}

export const sha256File = async (file) => createHash("sha256").update(await readFile(file)).digest("hex");
