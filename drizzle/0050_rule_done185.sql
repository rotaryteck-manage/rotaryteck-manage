-- 18.5v: remember when a daily rule has reached every frozen recipient device, so later 3-minute ticks skip the full check.
ALTER TABLE notification_rule_run921 ADD COLUMN completed_at TEXT NOT NULL DEFAULT '';
