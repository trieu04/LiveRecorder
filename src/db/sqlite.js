import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

// Thin wrapper so callers never touch node:sqlite directly. Swapping in
// better-sqlite3 later only changes this file.
export class Database {
  constructor(file, { migrations } = {}) {
    if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    this.file = file;
    this.db = new DatabaseSync(file);
    this.statements = new Map();
    this.depth = 0;
    this.db.exec("PRAGMA busy_timeout = 5000");
    if (file !== ":memory:") this.db.exec("PRAGMA journal_mode = WAL");
    this.db.exec("PRAGMA synchronous = NORMAL");
    this.db.exec("PRAGMA foreign_keys = ON");
    // Usernames and comments: readable by this user only.
    if (file !== ":memory:")
      for (const suffix of ["", "-wal", "-shm"])
        if (existsSync(file + suffix)) chmodSync(file + suffix, 0o600);
    if (migrations) migrate(this, migrations);
  }

  statement(sql) {
    let statement = this.statements.get(sql);
    if (!statement) this.statements.set(sql, (statement = this.db.prepare(sql)));
    return statement;
  }

  get(sql, ...params) {
    return this.statement(sql).get(...params);
  }

  all(sql, ...params) {
    return this.statement(sql).all(...params);
  }

  run(sql, ...params) {
    return this.statement(sql).run(...params);
  }

  exec(sql) {
    this.db.exec(sql);
  }

  // Nested calls join the outer transaction. IMMEDIATE takes the write lock up
  // front, so web and recorder wait on busy_timeout instead of failing later.
  transaction(fn) {
    if (this.depth) return fn();
    this.db.exec("BEGIN IMMEDIATE");
    this.depth++;
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      if (this.db.isTransaction) this.db.exec("ROLLBACK");
      throw error;
    } finally {
      this.depth--;
    }
  }

  close() {
    this.statements.clear();
    if (this.db.isOpen) this.db.close();
  }
}

// Files named NNN-name.sql, applied in order and tracked by user_version.
export function migrate(database, dir) {
  const current = database.get("PRAGMA user_version").user_version;
  const steps = readdirSync(dir)
    .map((file) => ({ file, version: Number(file.match(/^(\d+)-[\w-]+\.sql$/)?.[1]) }))
    .filter(({ version }) => Number.isSafeInteger(version) && version > 0)
    .sort((a, b) => a.version - b.version);
  const latest = steps.at(-1)?.version ?? 0;
  if (current > latest)
    throw Error(`${database.file} có phiên bản ${current}, mới hơn mã nguồn (${latest}). Hãy cập nhật mã.`);
  for (const { file, version } of steps) {
    if (version <= current) continue;
    database.transaction(() => {
      database.exec(readFileSync(join(dir, file), "utf8"));
      database.exec(`PRAGMA user_version = ${version}`);
    });
  }
}
