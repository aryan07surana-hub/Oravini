-- Per-viewer session count for webinar attendance.
--
-- A row in webinar_attendance is one viewer on one webinar; watch_seconds already
-- accumulates across visits. attend_count records how many separate sittings that was:
-- the heartbeat upsert increments it when the previous heartbeat is more than
-- 30 minutes old, which is treated as the viewer coming back rather than still watching.
--
-- Existing rows have been watched at least once, so they default to 1.
ALTER TABLE webinar_attendance
  ADD COLUMN IF NOT EXISTS attend_count INTEGER NOT NULL DEFAULT 1;
