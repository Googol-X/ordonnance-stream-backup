-- Create runbook_reports table for operational procedure results
CREATE TABLE public.runbook_reports (
  report_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_type TEXT NOT NULL, -- 'DAILY', 'WEEKLY', 'MONTHLY'
  status TEXT NOT NULL, -- 'PASS', 'WARNING', 'FAIL'
  executed_by TEXT,
  checks_performed JSONB NOT NULL DEFAULT '[]'::jsonb,
  results_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  alerts_json JSONB DEFAULT '[]'::jsonb,
  recommendations_json JSONB DEFAULT '[]'::jsonb,
  created_at_utc TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.runbook_reports ENABLE ROW LEVEL SECURITY;

-- Operators and admins can read runbook reports
CREATE POLICY "Operators can read runbook_reports"
ON public.runbook_reports
FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'admin'::app_role) OR 
  has_role(auth.uid(), 'operator'::app_role) OR 
  has_role(auth.uid(), 'reviewer'::app_role)
);

-- Admin can manage runbook reports
CREATE POLICY "Admin can manage runbook_reports"
ON public.runbook_reports
FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Create index
CREATE INDEX idx_runbook_reports_type_created ON public.runbook_reports(report_type, created_at_utc DESC);
CREATE INDEX idx_runbook_reports_status ON public.runbook_reports(status);