-- Add created_at_utc column to notifications_log for PII sanitization tracking
ALTER TABLE public.notifications_log 
ADD COLUMN IF NOT EXISTS created_at_utc TIMESTAMP WITH TIME ZONE DEFAULT NOW();

-- Backfill created_at_utc from horodatage_utc for existing records
UPDATE public.notifications_log 
SET created_at_utc = horodatage_utc 
WHERE created_at_utc IS NULL;

-- Add index for efficient PII sanitization queries
CREATE INDEX IF NOT EXISTS idx_notifications_log_created_at_utc 
ON public.notifications_log(created_at_utc);

-- Add comment for documentation
COMMENT ON COLUMN public.notifications_log.created_at_utc IS 'Standardized timestamp column for PII sanitization tracking and GDPR compliance';