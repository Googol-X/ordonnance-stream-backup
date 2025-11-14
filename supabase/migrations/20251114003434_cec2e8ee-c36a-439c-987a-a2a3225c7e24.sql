-- Create production_pilot_runs table for storing pre-go-live validation results
CREATE TABLE IF NOT EXISTS public.production_pilot_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL UNIQUE,
  pilot_lbm TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('success', 'failure', 'running')),
  report_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at_utc TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at_utc TIMESTAMPTZ DEFAULT now()
);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_production_pilot_runs_pilot_lbm ON public.production_pilot_runs(pilot_lbm);
CREATE INDEX IF NOT EXISTS idx_production_pilot_runs_created_at ON public.production_pilot_runs(created_at_utc DESC);
CREATE INDEX IF NOT EXISTS idx_production_pilot_runs_status ON public.production_pilot_runs(status);

-- Enable Row Level Security
ALTER TABLE public.production_pilot_runs ENABLE ROW LEVEL SECURITY;

-- Admin users can view all pilot runs
CREATE POLICY "Admins can view pilot runs"
  ON public.production_pilot_runs
  FOR SELECT
  USING (has_role(auth.uid(), 'admin'::app_role));

-- Service role can insert pilot runs (for edge functions)
CREATE POLICY "Service role can insert pilot runs"
  ON public.production_pilot_runs
  FOR INSERT
  WITH CHECK (true);

-- Operators can also view pilot runs
CREATE POLICY "Operators can view pilot runs"
  ON public.production_pilot_runs
  FOR SELECT
  USING (has_role(auth.uid(), 'operator'::app_role) OR has_role(auth.uid(), 'reviewer'::app_role));