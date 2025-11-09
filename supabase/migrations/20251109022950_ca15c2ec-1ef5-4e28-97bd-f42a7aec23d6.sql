-- ============================================
-- PILOT PREPROD SHADOW MODE - TABLES & BUCKET
-- ============================================

-- Table pour les oracles métier (tests/consignes/urgences attendus)
CREATE TABLE IF NOT EXISTS public.pilot_oracles (
  oracle_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_id TEXT NOT NULL UNIQUE,
  expected_tests JSONB NOT NULL DEFAULT '[]'::jsonb,
  expected_consignes JSONB NOT NULL DEFAULT '[]'::jsonb,
  expected_urgence TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at_utc TIMESTAMP WITH TIME ZONE DEFAULT now(),
  CONSTRAINT valid_urgence CHECK (expected_urgence IN ('U0', 'U1', 'U2', 'U3'))
);

CREATE INDEX idx_pilot_oracles_doc_id ON public.pilot_oracles(doc_id);
CREATE INDEX idx_pilot_oracles_created ON public.pilot_oracles(created_at_utc);

-- RLS Policies pour pilot_oracles
ALTER TABLE public.pilot_oracles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin can manage pilot_oracles"
  ON public.pilot_oracles
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Allow anon read for pilot execution"
  ON public.pilot_oracles
  FOR SELECT
  USING (true);

CREATE POLICY "Allow anon insert for pilot execution"
  ON public.pilot_oracles
  FOR INSERT
  WITH CHECK (true);

-- Table pour les KPIs journaliers du pilote
CREATE TABLE IF NOT EXISTS public.pilot_kpis_daily (
  snapshot_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID REFERENCES public.pilot_shadow_runs(run_id) ON DELETE CASCADE,
  snapshot_date DATE NOT NULL,
  docs_processed INTEGER NOT NULL DEFAULT 0,
  pass_rate NUMERIC(5,2),
  avg_confidence NUMERIC(5,3),
  consignes_count_avg NUMERIC(5,2),
  latency_p95_ms INTEGER,
  latency_avg_ms INTEGER,
  no_pii_in_logs BOOLEAN DEFAULT true,
  urgence_match_rate NUMERIC(5,2),
  oracle_accuracy_tests NUMERIC(5,2),
  oracle_accuracy_consignes NUMERIC(5,2),
  channel_stats JSONB DEFAULT '{}'::jsonb,
  anomalies JSONB DEFAULT '[]'::jsonb,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at_utc TIMESTAMP WITH TIME ZONE DEFAULT now()
);

CREATE INDEX idx_pilot_kpis_daily_run_id ON public.pilot_kpis_daily(run_id);
CREATE INDEX idx_pilot_kpis_daily_date ON public.pilot_kpis_daily(snapshot_date);
CREATE INDEX idx_pilot_kpis_daily_created ON public.pilot_kpis_daily(created_at_utc);

-- RLS Policies pour pilot_kpis_daily
ALTER TABLE public.pilot_kpis_daily ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin can manage pilot_kpis_daily"
  ON public.pilot_kpis_daily
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Allow anon read for pilot UI"
  ON public.pilot_kpis_daily
  FOR SELECT
  USING (true);

CREATE POLICY "Allow anon insert for pilot execution"
  ON public.pilot_kpis_daily
  FOR INSERT
  WITH CHECK (true);

-- Bucket de stockage pour les exports du pilote (TTL 30 jours)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'pilot-exports',
  'pilot-exports',
  false,
  10485760, -- 10MB
  ARRAY['application/json', 'application/pdf', 'text/csv']
)
ON CONFLICT (id) DO NOTHING;

-- Policies pour pilot-exports bucket
CREATE POLICY "Allow anon read pilot-exports"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'pilot-exports');

CREATE POLICY "Allow anon insert pilot-exports"
  ON storage.objects
  FOR INSERT
  WITH CHECK (bucket_id = 'pilot-exports');

CREATE POLICY "Admin can manage pilot-exports"
  ON storage.objects
  FOR ALL
  USING (bucket_id = 'pilot-exports' AND has_role(auth.uid(), 'admin'::app_role));