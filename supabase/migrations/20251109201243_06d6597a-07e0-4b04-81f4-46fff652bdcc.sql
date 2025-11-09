-- Create audit_logs table for comprehensive audit trail
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ip_address INET,
  user_agent TEXT
);

-- Index for fast querying by event type
CREATE INDEX IF NOT EXISTS idx_audit_logs_event ON public.audit_logs(event);

-- Index for user-specific audit trails
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs(user_id) WHERE user_id IS NOT NULL;

-- Index for time-based queries
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at_utc DESC);

-- Index for JSONB details queries
CREATE INDEX IF NOT EXISTS idx_audit_logs_details_json ON public.audit_logs USING GIN(details_json);

-- Enable RLS
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Admin can read all audit logs
CREATE POLICY "Admins can read all audit logs"
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- Users can read their own audit logs
CREATE POLICY "Users can read their own audit logs"
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- Service role can insert (edge functions use service role key)
CREATE POLICY "Service can insert audit logs"
  ON public.audit_logs
  FOR INSERT
  TO service_role
  WITH CHECK (true);

-- Cleanup function for old audit logs (retention policy)
CREATE OR REPLACE FUNCTION public.cleanup_old_audit_logs()
RETURNS void
LANGUAGE plpgsql
SET search_path = 'public'
AS $$
DECLARE
  retention_days INTEGER;
BEGIN
  -- Get retention from env or default to 90 days
  retention_days := COALESCE(current_setting('app.audit_retention_days', true)::INTEGER, 90);
  
  DELETE FROM public.audit_logs
  WHERE created_at_utc < NOW() - (retention_days || ' days')::INTERVAL;
END;
$$;