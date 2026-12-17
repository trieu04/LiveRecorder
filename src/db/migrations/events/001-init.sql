-- Recordings, interactions and viewer samples. Rebuilt from events.jsonl.
CREATE TABLE recordings (
  id              INTEGER PRIMARY KEY,
  node_id         TEXT NOT NULL,
  folder          TEXT NOT NULL,
  channel         TEXT NOT NULL,
  room_id         TEXT,
  quality         TEXT,
  disk            TEXT,
  started         INTEGER,
  ended           INTEGER,
  max_ms          INTEGER NOT NULL DEFAULT 0,
  video_started   INTEGER,
  closed          INTEGER NOT NULL DEFAULT 0,
  ingested_bytes  INTEGER NOT NULL DEFAULT 0,
  ingested_lines  INTEGER NOT NULL DEFAULT 0,
  skipped_lines   INTEGER NOT NULL DEFAULT 0,
  uploaded_bytes  INTEGER NOT NULL DEFAULT 0,
  files_dirty     INTEGER NOT NULL DEFAULT 0,
  summary         TEXT,
  UNIQUE (node_id, folder)
) STRICT;
CREATE INDEX recordings_channel ON recordings (channel, started);
CREATE INDEX recordings_room ON recordings (room_id);

CREATE TABLE users (
  id          INTEGER PRIMARY KEY,
  key         TEXT NOT NULL UNIQUE,
  tiktok_id   TEXT,
  sec_uid     TEXT,
  username    TEXT,
  nickname    TEXT,
  avatar_url  TEXT,
  profile     TEXT,
  first_at    INTEGER NOT NULL,
  last_at     INTEGER NOT NULL
) STRICT;
CREATE INDEX users_username ON users (username COLLATE NOCASE);

CREATE TABLE event_types (
  id    INTEGER PRIMARY KEY,
  name  TEXT NOT NULL UNIQUE
) STRICT;

CREATE TABLE events (
  id            INTEGER PRIMARY KEY,
  recording_id  INTEGER NOT NULL REFERENCES recordings (id) ON DELETE CASCADE,
  line          INTEGER NOT NULL,
  at            INTEGER NOT NULL,
  ms            INTEGER NOT NULL,
  source_at     INTEGER,
  type          INTEGER NOT NULL REFERENCES event_types (id),
  user_id       INTEGER REFERENCES users (id),
  message_id    TEXT,
  sequence      INTEGER,
  likes         INTEGER,
  gift_id       TEXT,
  gift_name     TEXT,
  diamonds      INTEGER,
  repeat_count  INTEGER,
  repeat_end    INTEGER,
  combo_count   INTEGER,
  group_id      TEXT,
  recipient_id  TEXT,
  text          TEXT,
  extra         TEXT,
  UNIQUE (recording_id, line)
) STRICT;
CREATE INDEX events_recording ON events (recording_id, at);
CREATE INDEX events_user ON events (user_id, at);
CREATE INDEX events_type ON events (type, at);
CREATE INDEX events_message ON events (message_id) WHERE message_id IS NOT NULL;

CREATE TABLE samples (
  recording_id  INTEGER NOT NULL REFERENCES recordings (id) ON DELETE CASCADE,
  line          INTEGER NOT NULL,
  at            INTEGER NOT NULL,
  ms            INTEGER NOT NULL,
  viewers       INTEGER,
  hearts        INTEGER,
  total_user    INTEGER,
  popularity    INTEGER
) STRICT;
CREATE INDEX samples_recording ON samples (recording_id, line);

CREATE TABLE system_events (
  id       INTEGER PRIMARY KEY,
  node_id  TEXT NOT NULL,
  seq      INTEGER NOT NULL,
  at       INTEGER NOT NULL,
  type     TEXT NOT NULL,
  channel  TEXT,
  folder   TEXT,
  data     TEXT,
  UNIQUE (node_id, seq)
) STRICT;
CREATE INDEX system_events_channel ON system_events (channel, at);

-- Search index for events.text, rowid = events.id. The ingester writes here in
-- the same transaction as events (no triggers) and folds đ to d first, which
-- unicode61 keeps. Contentless, so deleting needs only the rowid.
CREATE VIRTUAL TABLE events_fts USING fts5 (
  text, content = '', contentless_delete = 1,
  tokenize = 'unicode61 remove_diacritics 2'
);
