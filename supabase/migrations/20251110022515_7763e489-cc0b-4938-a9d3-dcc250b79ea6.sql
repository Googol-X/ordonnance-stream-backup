-- ============================================================================
-- FIX: SECURITY DEFINER VIEWS - Fix cron views
-- ============================================================================
-- This migration fixes the remaining SECURITY DEFINER views by recreating
-- cron_jobs_view and cron_job_runs_view with security_invoker = true

-- Drop existing cron views
DROP VIEW IF EXISTS public.cron_jobs_view;
DROP VIEW IF EXISTS public.cron_job_runs_view;

-- Recreate cron_jobs_view with security_invoker = true
-- Only admins should be able to view cron job configuration
CREATE VIEW public.cron_jobs_view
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
FROM cron.job
WHERE 
  -- Only admins can view cron jobs
  has_role(auth.uid(), 'admin'::app_role);

-- Recreate cron_job_runs_view with security_invoker = true
-- Only admins should be able to view cron job run history
CREATE VIEW public.cron_job_runs_view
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
  (end_time - start_time) AS duration
FROM cron.job_run_details
WHERE 
  -- Only admins can view cron job runs
  has_role(auth.uid(), 'admin'::app_role)
ORDER BY start_time DESC;

-- Grant appropriate permissions
GRANT SELECT ON public.cron_jobs_view TO authenticated;
GRANT SELECT ON public.cron_job_runs_view TO authenticated;