-- Table pour stocker les événements du pipeline
CREATE TABLE public.pipeline_events (
  event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_id TEXT NOT NULL REFERENCES public.ingestions(doc_id) ON DELETE CASCADE,
  step TEXT NOT NULL CHECK (step IN ('ingestion', 'ocr', 'parsing', 'rules', 'message_final', 'pipeline_complete', 'pipeline_failed')),
  status TEXT NOT NULL CHECK (status IN ('STARTED', 'SUCCESS', 'FAILED', 'WARNING')),
  severity TEXT CHECK (severity IN ('info', 'warning', 'critical')),
  payload_json JSONB DEFAULT '{}'::jsonb,
  runtime_ms INTEGER,
  error_message TEXT,
  created_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Table pour stocker les alertes système
CREATE TABLE public.system_alerts (
  alert_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_type TEXT NOT NULL CHECK (alert_type IN ('ocr_consecutive_errors', 'parsing_recurring_errors', 'low_confidence_spike', 'critical_urgency', 'slow_processing')),
  doc_id TEXT,
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
  message TEXT NOT NULL,
  metadata JSONB DEFAULT '{}'::jsonb,
  resolved BOOLEAN DEFAULT FALSE,
  created_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Index pour améliorer les performances
CREATE INDEX idx_pipeline_events_doc_id ON public.pipeline_events(doc_id);
CREATE INDEX idx_pipeline_events_step ON public.pipeline_events(step);
CREATE INDEX idx_pipeline_events_status ON public.pipeline_events(status);
CREATE INDEX idx_pipeline_events_created_at ON public.pipeline_events(created_at_utc DESC);
CREATE INDEX idx_system_alerts_type ON public.system_alerts(alert_type);
CREATE INDEX idx_system_alerts_severity ON public.system_alerts(severity);
CREATE INDEX idx_system_alerts_resolved ON public.system_alerts(resolved);
CREATE INDEX idx_system_alerts_created_at ON public.system_alerts(created_at_utc DESC);

-- RLS: Activer Row Level Security
ALTER TABLE public.pipeline_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_alerts ENABLE ROW LEVEL SECURITY;

-- Politique: Permettre toutes les opérations pour les utilisateurs authentifiés
CREATE POLICY "Allow all operations for authenticated users on pipeline_events"
  ON public.pipeline_events
  FOR ALL
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow all operations for authenticated users on system_alerts"
  ON public.system_alerts
  FOR ALL
  USING (true)
  WITH CHECK (true);

-- Politique: Permettre la lecture publique des événements
CREATE POLICY "Allow public read on pipeline_events"
  ON public.pipeline_events
  FOR SELECT
  USING (true);

-- Fonction pour obtenir les statistiques du pipeline
CREATE OR REPLACE FUNCTION public.get_pipeline_stats(
  last_n_docs INTEGER DEFAULT 50
)
RETURNS TABLE (
  total_docs BIGINT,
  success_rate NUMERIC,
  avg_runtime_ms NUMERIC,
  low_confidence_rate NUMERIC,
  critical_urgency_count BIGINT
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    COUNT(DISTINCT pe.doc_id) as total_docs,
    ROUND(
      (COUNT(DISTINCT CASE WHEN pe.status = 'SUCCESS' AND pe.step = 'pipeline_complete' THEN pe.doc_id END)::NUMERIC / 
      NULLIF(COUNT(DISTINCT pe.doc_id), 0)) * 100, 
      2
    ) as success_rate,
    ROUND(AVG(pe.runtime_ms), 0) as avg_runtime_ms,
    ROUND(
      (COUNT(DISTINCT CASE WHEN pe.payload_json->>'confidence_global' IS NOT NULL 
        AND (pe.payload_json->>'confidence_global')::NUMERIC < 0.85 THEN pe.doc_id END)::NUMERIC / 
      NULLIF(COUNT(DISTINCT pe.doc_id), 0)) * 100,
      2
    ) as low_confidence_rate,
    COUNT(DISTINCT CASE WHEN pe.payload_json->>'urgence_niveau' = 'U1' THEN pe.doc_id END) as critical_urgency_count
  FROM (
    SELECT DISTINCT ON (doc_id) *
    FROM public.pipeline_events
    ORDER BY doc_id, created_at_utc DESC
    LIMIT last_n_docs
  ) pe;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;