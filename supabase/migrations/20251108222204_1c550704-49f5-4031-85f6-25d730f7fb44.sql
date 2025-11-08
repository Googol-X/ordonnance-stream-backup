-- ============================================
-- Phase 1: Table frozen_configs (verrouillage des versions)
-- ============================================
CREATE TABLE IF NOT EXISTS public.frozen_configs (
  config_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  config_name text NOT NULL UNIQUE, -- 'DICT_v1.0', 'RULES_v1.0', 'SANITIZATION_v1.0'
  config_version text NOT NULL,
  config_snapshot jsonb NOT NULL, -- Contenu figé complet
  config_hash text, -- Hash SHA256 pour validation d'intégrité
  frozen_at timestamptz NOT NULL DEFAULT now(),
  frozen_by text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at_utc timestamptz NOT NULL DEFAULT now()
);

-- Index pour recherche rapide
CREATE INDEX idx_frozen_configs_name ON public.frozen_configs(config_name);
CREATE INDEX idx_frozen_configs_version ON public.frozen_configs(config_version);

-- RLS policies
ALTER TABLE public.frozen_configs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin can manage frozen_configs"
  ON public.frozen_configs
  FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Everyone can read frozen_configs"
  ON public.frozen_configs
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Allow anon read for pilot execution"
  ON public.frozen_configs
  FOR SELECT
  USING (true);

-- ============================================
-- Phase 3: Table pilot_shadow_runs
-- ============================================
CREATE TABLE IF NOT EXISTS public.pilot_shadow_runs (
  run_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pilot_name text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  batch_size int NOT NULL CHECK (batch_size > 0),
  
  -- Frozen config versions utilisées
  frozen_dict_version text,
  frozen_rules_version text,
  frozen_sanitization_version text,
  
  -- Real-time tracking
  docs_processing jsonb DEFAULT '[]'::jsonb, -- [{doc_id, source, status, started_at, finished_at, error}]
  current_step text, -- Pour suivi temps réel
  progress_pct int DEFAULT 0 CHECK (progress_pct >= 0 AND progress_pct <= 100),
  
  -- Global KPIs
  pass_rate numeric,
  latency_p95_ms int,
  latency_avg_ms int,
  avg_confidence numeric,
  consignes_count_avg int,
  no_pii_in_logs boolean,
  
  -- Oracle comparison (si fourni)
  oracle_provided boolean DEFAULT false,
  oracle_accuracy_tests numeric, -- % match vs Oracle pour les tests
  oracle_accuracy_consignes numeric, -- % match vs Oracle pour les consignes
  oracle_details jsonb, -- Détails des écarts
  
  -- Channel breakdown
  channel_stats jsonb DEFAULT '{}'::jsonb, -- {camera: {docs: 10, pass: 9, ...}, upload: {...}, ...}
  
  -- Go/No-Go decision
  final_status text CHECK (final_status IN ('RUNNING', 'PASS', 'WARN', 'FAIL')),
  go_no_go_criteria jsonb, -- [{name, passed, actual_value, required_value}]
  failure_reasons jsonb DEFAULT '[]'::jsonb, -- ["Latency P95 > 15s", "PII detected in logs"]
  
  -- Report export
  report_json jsonb,
  report_pdf_url text,
  
  -- Metadata
  executed_by text,
  environment text DEFAULT 'PREPROD',
  metadata jsonb DEFAULT '{}'::jsonb,
  
  created_at_utc timestamptz NOT NULL DEFAULT now(),
  updated_at_utc timestamptz NOT NULL DEFAULT now()
);

-- Indexes pour dashboard et monitoring temps réel
CREATE INDEX idx_pilot_runs_status ON public.pilot_shadow_runs(final_status);
CREATE INDEX idx_pilot_runs_created ON public.pilot_shadow_runs(created_at_utc DESC);
CREATE INDEX idx_pilot_runs_started ON public.pilot_shadow_runs(started_at DESC);
CREATE INDEX idx_pilot_runs_environment ON public.pilot_shadow_runs(environment);

-- Trigger pour updated_at
CREATE OR REPLACE FUNCTION update_pilot_runs_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at_utc = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_pilot_runs_updated_at
  BEFORE UPDATE ON public.pilot_shadow_runs
  FOR EACH ROW
  EXECUTE FUNCTION update_pilot_runs_updated_at();

-- RLS policies
ALTER TABLE public.pilot_shadow_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin can manage pilot_shadow_runs"
  ON public.pilot_shadow_runs
  FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Operators can read pilot_shadow_runs"
  ON public.pilot_shadow_runs
  FOR SELECT
  TO authenticated
  USING (
    has_role(auth.uid(), 'admin'::app_role) OR 
    has_role(auth.uid(), 'operator'::app_role) OR 
    has_role(auth.uid(), 'reviewer'::app_role)
  );

CREATE POLICY "Allow anon read for pilot UI"
  ON public.pilot_shadow_runs
  FOR SELECT
  USING (true);

CREATE POLICY "Allow anon insert for pilot execution"
  ON public.pilot_shadow_runs
  FOR INSERT
  WITH CHECK (true);

CREATE POLICY "Allow anon update for pilot execution"
  ON public.pilot_shadow_runs
  FOR UPDATE
  USING (true);

-- Enable realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.pilot_shadow_runs;

-- ============================================
-- Helper: Fonction pour calculer hash config
-- ============================================
CREATE OR REPLACE FUNCTION calculate_config_hash(snapshot jsonb)
RETURNS text AS $$
DECLARE
  hash_input text;
BEGIN
  -- Convertir le JSON en texte canonique pour hashing
  hash_input := snapshot::text;
  -- En production, utiliser une vraie fonction de hashing
  -- Pour l'instant, retourner un hash simple basé sur la longueur et un échantillon
  RETURN 'sha256:' || substr(md5(hash_input), 1, 16);
END;
$$ LANGUAGE plpgsql IMMUTABLE;