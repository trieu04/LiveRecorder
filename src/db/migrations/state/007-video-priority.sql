-- Recordings with a picture go first to the machine with the smallest
-- video_priority that has room (fd 1 with its HDD, osv 2). Equal priorities
-- fall back to load as before.
ALTER TABLE nodes ADD COLUMN video_priority INTEGER NOT NULL DEFAULT 1;
