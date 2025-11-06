-- Create preprod_runs table for test execution tracking
CREATE TABLE IF NOT EXISTS public.preprod_runs (
  run_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at_utc timestamp with time zone NOT NULL DEFAULT now(),
  doc_id text NOT NULL,
  test_case_number integer NOT NULL,
  confidence_global numeric,
  nb_tests_extraits integer,
  parsing_success boolean DEFAULT false,
  message_generated boolean DEFAULT false,
  pii_leak_detected boolean DEFAULT false,
  urgence_niveau text,
  pipeline_status text,
  errors_json jsonb DEFAULT '[]'::jsonb,
  metadata_json jsonb DEFAULT '{}'::jsonb
);

-- Create preprod_reports table for validation summaries
CREATE TABLE IF NOT EXISTS public.preprod_reports (
  report_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at_utc timestamp with time zone NOT NULL DEFAULT now(),
  report_type text NOT NULL,
  status text NOT NULL,
  score numeric,
  total_checks integer DEFAULT 0,
  passed_checks integer DEFAULT 0,
  failed_checks integer DEFAULT 0,
  warnings_count integer DEFAULT 0,
  errors_json jsonb DEFAULT '[]'::jsonb,
  details_json jsonb DEFAULT '{}'::jsonb,
  environment text DEFAULT 'PREPROD'
);

-- Create preprod_test_cases table for managing test documents
CREATE TABLE IF NOT EXISTS public.preprod_test_cases (
  test_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at_utc timestamp with time zone NOT NULL DEFAULT now(),
  test_number integer NOT NULL UNIQUE,
  doc_id text,
  expected_tests integer,
  expected_urgence text,
  description text,
  active boolean DEFAULT true
);

-- Enable RLS
ALTER TABLE public.preprod_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.preprod_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.preprod_test_cases ENABLE ROW LEVEL SECURITY;

-- RLS Policies for preprod_runs
CREATE POLICY "Admin can manage preprod_runs"
  ON public.preprod_runs
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Reviewers can read preprod_runs"
  ON public.preprod_runs
  FOR SELECT
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'reviewer'::app_role));

-- RLS Policies for preprod_reports
CREATE POLICY "Admin can manage preprod_reports"
  ON public.preprod_reports
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Reviewers can read preprod_reports"
  ON public.preprod_reports
  FOR SELECT
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'reviewer'::app_role));

-- RLS Policies for preprod_test_cases
CREATE POLICY "Admin can manage preprod_test_cases"
  ON public.preprod_test_cases
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Reviewers can read preprod_test_cases"
  ON public.preprod_test_cases
  FOR SELECT
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'reviewer'::app_role));

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_preprod_runs_created ON public.preprod_runs(created_at_utc DESC);
CREATE INDEX IF NOT EXISTS idx_preprod_runs_doc_id ON public.preprod_runs(doc_id);
CREATE INDEX IF NOT EXISTS idx_preprod_reports_created ON public.preprod_reports(created_at_utc DESC);
CREATE INDEX IF NOT EXISTS idx_preprod_reports_type ON public.preprod_reports(report_type);