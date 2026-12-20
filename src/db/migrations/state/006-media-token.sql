-- Token for the read-only media socket of each machine. Each machine sets
-- its own; it is kept on the primary only and never sent to secondaries.
ALTER TABLE nodes ADD COLUMN media_token TEXT;
