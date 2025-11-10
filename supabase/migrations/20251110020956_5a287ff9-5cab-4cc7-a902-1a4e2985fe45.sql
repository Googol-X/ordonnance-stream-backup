-- Create table for manual HDS audit runs
CREATE TABLE public.hds_audit_manual_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  executed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  score NUMERIC(5,2) NOT NULL,
  status TEXT NOT NULL,
  report_id UUID REFERENCES public.audit_reports(report_id) ON DELETE CASCADE,
  archive_path TEXT,
  pii_rate NUMERIC(5,2),
  cron_rate NUMERIC(5,2),
  alert_count INTEGER DEFAULT 0,
  error_rate NUMERIC(5,2),
  metadata_json JSONB DEFAULT '{}'::jsonb,
  created_at_utc TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.hds_audit_manual_runs ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Admins can manage manual runs"
ON public.hds_audit_manual_runs
FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Reviewers and operators can read manual runs"
ON public.hds_audit_manual_runs
FOR SELECT
USING (
  has_role(auth.uid(), 'admin'::app_role) OR 
  has_role(auth.uid(), 'reviewer'::app_role) OR
  has_role(auth.uid(), 'operator'::app_role)
);

CREATE POLICY "Service role can insert manual runs"
ON public.hds_audit_manual_runs
FOR INSERT
WITH CHECK (true);

-- Create indexes for performance
CREATE INDEX idx_hds_manual_runs_executed_at ON public.hds_audit_manual_runs(executed_at DESC);
CREATE INDEX idx_hds_manual_runs_executed_by ON public.hds_audit_manual_runs(executed_by);