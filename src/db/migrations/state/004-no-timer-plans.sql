-- Timed plans and stop times were removed: only auto plans remain, and they
-- run until turned off.
UPDATE plans SET deleted = 1 WHERE mode = 'timer' AND deleted = 0;
UPDATE plans SET start = 0, end = 0 WHERE start != 0 OR end != 0;
