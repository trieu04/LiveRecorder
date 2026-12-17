-- Read and upload positions of each machine's system-events.jsonl.
CREATE TABLE system_files (
  node_id         TEXT PRIMARY KEY,
  ingested_bytes  INTEGER NOT NULL DEFAULT 0,
  ingested_lines  INTEGER NOT NULL DEFAULT 0,
  uploaded_bytes  INTEGER NOT NULL DEFAULT 0
) STRICT;
