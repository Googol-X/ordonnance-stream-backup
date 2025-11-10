-- Table pour stocker les checksums d'intégrité des snapshots de recovery
CREATE TABLE IF NOT EXISTS public.recovery_integrity_checksums (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_timestamp TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  snapshot_path TEXT NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  tables_included TEXT[] NOT NULL,
  metadata_json JSONB DEFAULT '{}'::jsonb,
  created_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Table pour stocker les diagnostics de dégradation HDS
CREATE TABLE IF NOT EXISTS public.hds_recovery_diagnostics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  triggered_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  previous_score NUMERIC NOT NULL,
  causes_identified JSONB NOT NULL DEFAULT '[]'::jsonb,
  corrective_actions JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'IN_PROGRESS',
  restored_score NUMERIC,
  recovery_duration_minutes INTEGER,
  snapshot_id UUID REFERENCES public.recovery_integrity_checksums(id),
  report_path TEXT,
  created_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  completed_at_utc TIMESTAMP WITH TIME ZONE
);

-- Index pour performance
CREATE INDEX IF NOT EXISTS idx_recovery_checksums_timestamp 
  ON public.recovery_integrity_checksums(snapshot_timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_recovery_diagnostics_status 
  ON public.hds_recovery_diagnostics(status);

CREATE INDEX IF NOT EXISTS idx_recovery_diagnostics_triggered 
  ON public.hds_recovery_diagnostics(triggered_at DESC);

-- RLS policies
ALTER TABLE public.recovery_integrity_checksums ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hds_recovery_diagnostics ENABLE ROW LEVEL SECURITY;

-- Admins peuvent lire les checksums
CREATE POLICY "Admins can read recovery checksums"
  ON public.recovery_integrity_checksums
  FOR SELECT
  USING (has_role(auth.uid(), 'admin'));

-- Service role peut insérer les checksums
CREATE POLICY "Service role can insert recovery checksums"
  ON public.recovery_integrity_checksums
  FOR INSERT
  WITH CHECK (true);

-- Admins peuvent lire les diagnostics
CREATE POLICY "Admins can read recovery diagnostics"
  ON public.hds_recovery_diagnostics
  FOR SELECT
  USING (has_role(auth.uid(), 'admin'));

-- Service role peut gérer les diagnostics
CREATE POLICY "Service role can manage recovery diagnostics"
  ON public.hds_recovery_diagnostics
  FOR ALL
  USING (true)
  WITH CHECK (true);