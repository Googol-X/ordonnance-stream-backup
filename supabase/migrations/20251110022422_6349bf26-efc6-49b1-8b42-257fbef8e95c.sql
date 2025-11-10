-- ============================================================================
-- FIX: SECURITY DEFINER VIEWS - Recreate with security_invoker = true
-- ============================================================================
-- This migration fixes the security issue where views bypass RLS policies
-- by recreating them with security_invoker = true and proper access controls

-- Drop existing views
DROP VIEW IF EXISTS public.audit_logs_view;
DROP VIEW IF EXISTS public.audit_reports_view;

-- Recreate audit_logs_view with security_invoker = true
-- Only shows logs that the current user is authorized to see based on RLS policies
CREATE VIEW public.audit_logs_view
WITH (security_invoker = true)
AS
SELECT 
  actor_user_id,
  event,
  doc_id,
  details_json,
  ip_address,
  duration_ms,
  created_at_utc,
  action,
  success
FROM public.audit_logs
WHERE 
  -- Admins can see all logs
  has_role(auth.uid(), 'admin'::app_role)
  -- Users can see their own logs
  OR actor_user_id = auth.uid();

-- Recreate audit_reports_view with security_invoker = true
-- Only shows reports that the current user is authorized to see
CREATE VIEW public.audit_reports_view
WITH (security_invoker = true)
AS
SELECT 
  score,
  report_id,
  points_faibles,
  created_at_utc,
  points_forts,
  date_execution
FROM public.audit_reports
WHERE 
  -- Admins, reviewers, and operators can see all reports
  has_role(auth.uid(), 'admin'::app_role)
  OR has_role(auth.uid(), 'reviewer'::app_role)
  OR has_role(auth.uid(), 'operator'::app_role);

-- Grant appropriate permissions
GRANT SELECT ON public.audit_logs_view TO authenticated;
GRANT SELECT ON public.audit_reports_view TO authenticated;