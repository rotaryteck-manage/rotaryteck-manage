-- 18.2v: additive indexes only. No table or row is changed.
-- Today's daily work: start from entries that have not ended yet instead of every past entry.
CREATE INDEX IF NOT EXISTS schedule_entries_kind_end182 ON schedule_entries(kind,end_day,day);
-- Hourly cleanup of finished notification runs and old save receipts.
CREATE INDEX IF NOT EXISTS notification_runs125_created182 ON notification_runs125(created_at);
CREATE INDEX IF NOT EXISTS state_commits_created182 ON state_commits(created_at);
