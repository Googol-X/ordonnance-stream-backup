-- Tables pour le test de couverture du dictionnaire
CREATE TABLE IF NOT EXISTS test_coverage_runs (
  run_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  total_prescriptions int NOT NULL DEFAULT 0,
  processed_prescriptions int NOT NULL DEFAULT 0,
  total_tests_expected int NOT NULL DEFAULT 0,
  total_tests_detected int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'PENDING',
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS test_coverage_results (
  result_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES test_coverage_runs(run_id) ON DELETE CASCADE,
  doc_id text NOT NULL,
  tests_expected text[] NOT NULL DEFAULT '{}',
  tests_detected text[] NOT NULL DEFAULT '{}',
  tests_missed text[] NOT NULL DEFAULT '{}',
  processing_time_ms int,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Index pour améliorer les performances
CREATE INDEX IF NOT EXISTS idx_test_coverage_results_run_id ON test_coverage_results(run_id);
CREATE INDEX IF NOT EXISTS idx_test_coverage_results_doc_id ON test_coverage_results(doc_id);
CREATE INDEX IF NOT EXISTS idx_test_coverage_runs_status ON test_coverage_runs(status);
CREATE INDEX IF NOT EXISTS idx_test_coverage_runs_started_at ON test_coverage_runs(started_at DESC);

-- RLS policies
ALTER TABLE test_coverage_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE test_coverage_results ENABLE ROW LEVEL SECURITY;

-- Admins can manage everything
CREATE POLICY "Admins can manage test_coverage_runs"
ON test_coverage_runs FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can manage test_coverage_results"
ON test_coverage_results FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Service role can insert and update
CREATE POLICY "Service can manage test_coverage_runs"
ON test_coverage_runs FOR ALL
TO service_role
USING (true)
WITH CHECK (true);

CREATE POLICY "Service can manage test_coverage_results"
ON test_coverage_results FOR ALL
TO service_role
USING (true)
WITH CHECK (true);