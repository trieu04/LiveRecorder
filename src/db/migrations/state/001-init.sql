-- Shared data (channels, labels, settings, plans, accounts, nodes) and the
-- machine's own settings. The primary hands out rev; secondaries keep a copy.
CREATE TABLE meta (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
) STRICT;

CREATE TABLE nodes (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  role        TEXT NOT NULL CHECK (role IN ('primary', 'secondary')),
  token_hash  TEXT,
  max_jobs    INTEGER NOT NULL DEFAULT 4,
  video       INTEGER NOT NULL DEFAULT 1,
  last_seen   INTEGER,
  revoked_at  INTEGER,
  rev         INTEGER NOT NULL
) STRICT;
CREATE INDEX nodes_rev ON nodes (rev);

-- saved_at and pinned_at keep the order the user added channels in.
CREATE TABLE channels (
  name       TEXT PRIMARY KEY,
  saved      INTEGER NOT NULL DEFAULT 0,
  saved_at   INTEGER,
  pinned     INTEGER NOT NULL DEFAULT 0,
  pinned_at  INTEGER,
  note       TEXT NOT NULL DEFAULT '',
  rev        INTEGER NOT NULL
) STRICT;
CREATE INDEX channels_rev ON channels (rev);

CREATE TABLE channel_tags (
  name      TEXT NOT NULL,
  tag       TEXT NOT NULL,
  label     TEXT NOT NULL,
  added_at  INTEGER NOT NULL,
  deleted   INTEGER NOT NULL DEFAULT 0,
  rev       INTEGER NOT NULL,
  PRIMARY KEY (name, tag)
) STRICT;
CREATE INDEX channel_tags_rev ON channel_tags (rev);

CREATE TABLE channel_settings (
  name             TEXT PRIMARY KEY,
  quality          TEXT,
  adaptive         INTEGER,
  interval         INTEGER,
  preview_minutes  INTEGER,
  rev              INTEGER NOT NULL
) STRICT;
CREATE INDEX channel_settings_rev ON channel_settings (rev);

-- owner = '' while a secondary waits for the primary to pick a machine.
CREATE TABLE plans (
  name             TEXT PRIMARY KEY,
  home             TEXT NOT NULL,
  owner            TEXT NOT NULL,
  mode             TEXT NOT NULL CHECK (mode IN ('timer', 'auto')),
  quality          TEXT NOT NULL,
  adaptive         INTEGER NOT NULL,
  interval         INTEGER NOT NULL,
  preview_minutes  INTEGER,
  start            INTEGER NOT NULL,
  end              INTEGER NOT NULL,
  deleted          INTEGER NOT NULL DEFAULT 0,
  rev              INTEGER NOT NULL
) STRICT;
CREATE INDEX plans_rev ON plans (rev);

CREATE TABLE accounts (
  name          TEXT PRIMARY KEY,
  display_name  TEXT,
  avatar_sha    TEXT,
  fetched_at    INTEGER,
  rev           INTEGER NOT NULL
) STRICT;
CREATE INDEX accounts_rev ON accounts (rev);

CREATE TABLE settings (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL,
  rev    INTEGER NOT NULL
) STRICT;
CREATE INDEX settings_rev ON settings (rev);

-- This machine only, never synced.
CREATE TABLE local_settings (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
) STRICT;

CREATE TABLE plan_runtime (
  name        TEXT PRIMARY KEY,
  status      TEXT,
  last_check  INTEGER,
  disk        TEXT,
  folder      TEXT
) STRICT;

-- Secondary: changes the primary has not confirmed yet.
CREATE TABLE outbox (
  op_id       TEXT PRIMARY KEY,
  created_at  INTEGER NOT NULL,
  entity      TEXT NOT NULL,
  key         TEXT NOT NULL,
  op          TEXT NOT NULL,
  payload     TEXT NOT NULL
) STRICT;
CREATE INDEX outbox_created ON outbox (created_at);

-- Primary: operations already applied, so a resent batch is not applied twice.
CREATE TABLE applied_ops (
  op_id   TEXT PRIMARY KEY,
  result  TEXT NOT NULL,
  at      INTEGER NOT NULL
) STRICT;
