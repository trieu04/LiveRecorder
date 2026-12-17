-- The machine a channel records on when started from its saved options.
-- NULL lets the primary choose by load.
ALTER TABLE channel_settings ADD COLUMN node TEXT;
