-- Fix pipeline_events severity constraint to accept case-insensitive values
ALTER TABLE pipeline_events DROP CONSTRAINT IF EXISTS pipeline_events_severity_check;

-- Add new constraint that accepts case-insensitive severity values
ALTER TABLE pipeline_events ADD CONSTRAINT pipeline_events_severity_check 
  CHECK (severity IS NULL OR LOWER(severity) IN ('info', 'warning', 'error', 'critical'));