-- A separate limit for recordings with video: max_jobs now counts data-only
-- recordings (quality none/audio), max_video those with a picture.
ALTER TABLE nodes ADD COLUMN max_video INTEGER NOT NULL DEFAULT 2;
UPDATE nodes SET max_video = CASE WHEN video = 0 THEN 0 ELSE max_jobs END;
ALTER TABLE nodes DROP COLUMN video;
