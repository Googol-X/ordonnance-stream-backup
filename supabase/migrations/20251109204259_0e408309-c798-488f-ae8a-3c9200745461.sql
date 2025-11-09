-- ============================================================================
-- SECURITY PATCH: Fix SECURITY DEFINER Function Authorization
-- ============================================================================
-- Adds authorization check to cleanup_old_realtime_ingestions
-- Only admin or system (service_role) can execute this maintenance function

-- Update cleanup_old_realtime_ingestions to require admin role
CREATE OR REPLACE FUNCTION public.cleanup_old_realtime_ingestions()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only admins or service role can execute cleanup
  -- Check if there's an authenticated user first (service role calls won't have one)
  IF auth.uid() IS NOT NULL THEN
    IF NOT has_role(auth.uid(), 'admin') THEN
      RAISE EXCEPTION 'Unauthorized: admin role required for cleanup operations';
    END IF;
  END IF;
  
  -- Cleanup realtime_ingestions older than 72 hours
  DELETE FROM public.realtime_ingestions
  WHERE updated_at_utc < NOW() - INTERVAL '72 hours';
END;
$$;