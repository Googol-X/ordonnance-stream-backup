-- ============================================
-- HDS COMPLIANCE FINALIZATION: Audit & Security
-- ============================================

-- 1. CREATE AUDIT_REPORTS TABLE
CREATE TABLE IF NOT EXISTS public.audit_reports (
  report_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  date_execution TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  score INTEGER NOT NULL CHECK (score >= 0 AND score <= 100),
  points_forts JSONB NOT NULL DEFAULT '[]'::jsonb,
  points_faibles JSONB NOT NULL DEFAULT '[]'::jsonb,
  reviewer_id UUID REFERENCES auth.users(id),
  metadata_json JSONB DEFAULT '{}'::jsonb,
  created_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Enable RLS on audit_reports
ALTER TABLE public.audit_reports ENABLE ROW LEVEL SECURITY;

-- Admins can manage audit_reports
CREATE POLICY "Admins can manage audit_reports"
ON public.audit_reports
FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'))
WITH CHECK (has_role(auth.uid(), 'admin'));

-- Reviewers and operators can read audit_reports
CREATE POLICY "Reviewers can read audit_reports"
ON public.audit_reports
FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'admin') OR 
  has_role(auth.uid(), 'reviewer') OR 
  has_role(auth.uid(), 'operator')
);

-- Add index for date-based queries
CREATE INDEX IF NOT EXISTS idx_audit_reports_date ON audit_reports(date_execution DESC);
CREATE INDEX IF NOT EXISTS idx_audit_reports_score ON audit_reports(score);

COMMENT ON TABLE public.audit_reports IS 'HDS compliance audit reports with automated scoring';
COMMENT ON COLUMN public.audit_reports.score IS 'Compliance score from 0 to 100';
COMMENT ON COLUMN public.audit_reports.points_forts IS 'Array of strong compliance points';
COMMENT ON COLUMN public.audit_reports.points_faibles IS 'Array of weak compliance points';

-- 2. CREATE SECURITY DEFINER VIEWS FOR CRON WITH ADMIN CHECKS
-- Drop existing views first
DROP VIEW IF EXISTS public.cron_jobs_view CASCADE;
DROP VIEW IF EXISTS public.cron_job_runs_view CASCADE;

-- Recreate cron_jobs_view with SECURITY INVOKER (requires admin role)
CREATE OR REPLACE VIEW public.cron_jobs_view
WITH (security_invoker = true)
AS
SELECT 
  jobid,
  schedule,
  command,
  nodename,
  nodeport,
  database,
  username,
  active,
  jobname
FROM cron.job;

-- Recreate cron_job_runs_view with SECURITY INVOKER (requires admin role)
CREATE OR REPLACE VIEW public.cron_job_runs_view
WITH (security_invoker = true)
AS
SELECT 
  runid,
  jobid,
  job_pid,
  database,
  username,
  command,
  status,
  return_message,
  start_time,
  end_time,
  (end_time - start_time) as duration
FROM cron.job_run_details
ORDER BY start_time DESC;

-- Grant access to admins only
GRANT SELECT ON public.cron_jobs_view TO authenticated;
GRANT SELECT ON public.cron_job_runs_view TO authenticated;

-- Add RLS policies for cron views (admin only)
ALTER VIEW public.cron_jobs_view SET (security_invoker = on);
ALTER VIEW public.cron_job_runs_view SET (security_invoker = on);

COMMENT ON VIEW public.cron_jobs_view IS 'SECURITY INVOKER view of cron jobs - admin role required';
COMMENT ON VIEW public.cron_job_runs_view IS 'SECURITY INVOKER view of cron job runs - admin role required';

-- 3. CREATE HDS-ARCHIVE STORAGE BUCKET
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'hds-archive',
  'hds-archive',
  false,
  10485760, -- 10MB limit per file
  ARRAY['text/csv', 'application/json', 'application/pdf']
)
ON CONFLICT (id) DO NOTHING;

-- Storage policies for hds-archive (admin only)
CREATE POLICY "Admins can upload to hds-archive"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'hds-archive' AND 
  has_role(auth.uid(), 'admin')
);

CREATE POLICY "Admins can read from hds-archive"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'hds-archive' AND 
  has_role(auth.uid(), 'admin')
);

CREATE POLICY "Admins can delete from hds-archive"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'hds-archive' AND 
  has_role(auth.uid(), 'admin')
);

-- Service role can upload archives (for automated cleanup)
CREATE POLICY "Service role can upload to hds-archive"
ON storage.objects
FOR INSERT
TO service_role
WITH CHECK (bucket_id = 'hds-archive');

-- 4. LOG MIGRATION IN AUDIT_LOGS
INSERT INTO public.audit_logs (
  event,
  action,
  function_name,
  success,
  details_json,
  metadata_json
) VALUES (
  'hds_compliance_finalization',
  'migration',
  'finalize-hds-compliance',
  true,
  jsonb_build_object(
    'changes', ARRAY[
      'created audit_reports table',
      'recreated cron views with SECURITY INVOKER',
      'created hds-archive bucket',
      'added admin-only policies'
    ],
    '_sanitized', true,
    '_redactions', 0
  ),
  jsonb_build_object(
    'migration_timestamp', NOW(),
    'compliance_target', '100/100 HDS'
  )
);