-- A short label (OSV, FD, MAC) and one of six fixed colors per machine, so
-- every page shows which machine records what with the same badge.
ALTER TABLE nodes ADD COLUMN label TEXT;
ALTER TABLE nodes ADD COLUMN color TEXT;
