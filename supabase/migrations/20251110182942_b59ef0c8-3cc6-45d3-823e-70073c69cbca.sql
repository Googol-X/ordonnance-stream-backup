-- Create HDS monitoring reports table
CREATE TABLE public.hds_monitoring_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  score NUMERIC NOT NULL,
  pii_sanitization_rate NUMERIC,
  cron_success_rate NUMERIC,
  audit_errors_rate NUMERIC,
  alerts_count INTEGER DEFAULT 0,
  report_json JSONB NOT NULL DEFAULT '{}',
  environment TEXT NOT NULL DEFAULT 'PRODUCTION',
  actor_user_id UUID,
  CONSTRAINT score_range CHECK (score >= 0 AND score <= 100)
);

-- Enable RLS
ALTER TABLE public.hds_monitoring_reports ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Admins can read monitoring reports"
  ON public.hds_monitoring_reports
  FOR SELECT
  USING (has_role(auth.uid(), 'admin'));

CREATE POLICY "Service role can insert monitoring reports"
  ON public.hds_monitoring_reports
  FOR INSERT
  WITH CHECK (true);

-- Create index for performance
CREATE INDEX idx_hds_monitoring_reports_created_at ON public.hds_monitoring_reports(created_at DESC);
CREATE INDEX idx_hds_monitoring_reports_score ON public.hds_monitoring_reports(score);
CREATE INDEX idx_hds_monitoring_reports_environment ON public.hds_monitoring_reports(environment);

-- Comment
COMMENT ON TABLE public.hds_monitoring_reports IS 'Continuous HDS compliance monitoring reports - generated every 6 hours';
