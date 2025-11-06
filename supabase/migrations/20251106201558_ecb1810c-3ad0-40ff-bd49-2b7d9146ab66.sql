-- Table pour stocker les snapshots de monitoring quotidiens
CREATE TABLE public.monitoring_snapshots (
  snapshot_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_date DATE NOT NULL UNIQUE,
  snapshot_json JSONB NOT NULL,
  created_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Index pour améliorer les performances
CREATE INDEX idx_monitoring_snapshots_date ON public.monitoring_snapshots(snapshot_date DESC);

-- RLS: Activer Row Level Security
ALTER TABLE public.monitoring_snapshots ENABLE ROW LEVEL SECURITY;

-- Politique: Permettre toutes les opérations pour les utilisateurs authentifiés
CREATE POLICY "Allow all operations for authenticated users on monitoring_snapshots"
  ON public.monitoring_snapshots
  FOR ALL
  USING (true)
  WITH CHECK (true);

-- Politique: Permettre la lecture publique
CREATE POLICY "Allow public read on monitoring_snapshots"
  ON public.monitoring_snapshots
  FOR SELECT
  USING (true);

-- Vue pour les KPI en temps réel
CREATE OR REPLACE VIEW public.realtime_kpis AS
SELECT
  -- OCR Quality
  ROUND(AVG(i.confidence_global)::NUMERIC, 3) as avg_confidence_global,
  ROUND(MIN(i.confidence_global)::NUMERIC, 3) as min_confidence,
  ROUND(MAX(i.confidence_global)::NUMERIC, 3) as max_confidence,
  ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY i.confidence_global)::NUMERIC, 3) as median_confidence,
  
  -- Parsing Quality
  ROUND(AVG(CAST(pt.stats_json->>'nb_tests_valides' AS INTEGER))::NUMERIC, 1) as avg_tests_extraits,
  ROUND(AVG(CAST(pt.stats_json->>'nb_low_confidence' AS INTEGER))::NUMERIC, 1) as avg_low_confidence,
  
  -- Pipeline Performance
  COUNT(DISTINCT CASE WHEN pe.step = 'pipeline_complete' AND pe.status = 'SUCCESS' THEN pe.doc_id END) as pipeline_success,
  COUNT(DISTINCT CASE WHEN pe.step = 'pipeline_failed' THEN pe.doc_id END) as pipeline_failed,
  ROUND(AVG(CASE WHEN pe.step = 'pipeline_complete' THEN pe.runtime_ms END)::NUMERIC, 0) as avg_total_runtime_ms,
  
  -- Urgence Distribution
  COUNT(DISTINCT CASE WHEN CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U1' THEN ro.doc_id END) as urgence_u1_count,
  COUNT(DISTINCT CASE WHEN CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U2' THEN ro.doc_id END) as urgence_u2_count,
  COUNT(DISTINCT CASE WHEN CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U3' THEN ro.doc_id END) as urgence_u3_count,
  COUNT(DISTINCT CASE WHEN CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U0' THEN ro.doc_id END) as urgence_u0_count,
  
  -- Volumes
  COUNT(DISTINCT i.doc_id) as total_documents,
  COUNT(DISTINCT dp.doc_id) as total_dossiers_patient
  
FROM public.ingestions i
LEFT JOIN public.parsed_tests pt ON i.doc_id = pt.doc_id
LEFT JOIN public.rules_outputs ro ON i.doc_id = ro.doc_id
LEFT JOIN public.dossiers_patient dp ON i.doc_id = dp.doc_id
LEFT JOIN public.pipeline_events pe ON i.doc_id = pe.doc_id
WHERE i.created_at_utc >= NOW() - INTERVAL '7 days';

-- Fonction pour calculer les KPI sur une période
CREATE OR REPLACE FUNCTION public.calculate_kpis(
  start_date TIMESTAMP WITH TIME ZONE,
  end_date TIMESTAMP WITH TIME ZONE
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result JSONB;
BEGIN
  SELECT jsonb_build_object(
    'ocr_quality', jsonb_build_object(
      'avg_confidence', ROUND(AVG(i.confidence_global)::NUMERIC, 3),
      'min_confidence', ROUND(MIN(i.confidence_global)::NUMERIC, 3),
      'max_confidence', ROUND(MAX(i.confidence_global)::NUMERIC, 3),
      'p25_confidence', ROUND(PERCENTILE_CONT(0.25) WITHIN GROUP (ORDER BY i.confidence_global)::NUMERIC, 3),
      'p50_confidence', ROUND(PERCENTILE_CONT(0.50) WITHIN GROUP (ORDER BY i.confidence_global)::NUMERIC, 3),
      'p75_confidence', ROUND(PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY i.confidence_global)::NUMERIC, 3),
      'low_confidence_count', COUNT(*) FILTER (WHERE i.confidence_global < 0.70),
      'low_confidence_pct', ROUND((COUNT(*) FILTER (WHERE i.confidence_global < 0.70)::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 2)
    ),
    'parsing_quality', jsonb_build_object(
      'avg_tests_extraits', ROUND(AVG(CAST(pt.stats_json->>'nb_tests_valides' AS INTEGER))::NUMERIC, 1),
      'avg_low_confidence', ROUND(AVG(CAST(pt.stats_json->>'nb_low_confidence' AS INTEGER))::NUMERIC, 1),
      'empty_count', COUNT(*) FILTER (WHERE CAST(pt.stats_json->>'nb_tests_valides' AS INTEGER) = 0),
      'empty_pct', ROUND((COUNT(*) FILTER (WHERE CAST(pt.stats_json->>'nb_tests_valides' AS INTEGER) = 0)::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 2)
    ),
    'urgence_distribution', jsonb_build_object(
      'u1_count', COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U1'),
      'u2_count', COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U2'),
      'u3_count', COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U3'),
      'u0_count', COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U0')
    ),
    'pipeline_performance', jsonb_build_object(
      'success_count', COUNT(DISTINCT CASE WHEN pe.step = 'pipeline_complete' AND pe.status = 'SUCCESS' THEN pe.doc_id END),
      'failed_count', COUNT(DISTINCT CASE WHEN pe.step = 'pipeline_failed' THEN pe.doc_id END),
      'avg_runtime_ms', ROUND(AVG(CASE WHEN pe.step = 'pipeline_complete' THEN pe.runtime_ms END)::NUMERIC, 0),
      'p95_runtime_ms', ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY CASE WHEN pe.step = 'pipeline_complete' THEN pe.runtime_ms END)::NUMERIC, 0)
    ),
    'volumes', jsonb_build_object(
      'total_documents', COUNT(DISTINCT i.doc_id),
      'total_dossiers', COUNT(DISTINCT dp.doc_id)
    )
  ) INTO result
  FROM public.ingestions i
  LEFT JOIN public.parsed_tests pt ON i.doc_id = pt.doc_id
  LEFT JOIN public.rules_outputs ro ON i.doc_id = ro.doc_id
  LEFT JOIN public.dossiers_patient dp ON i.doc_id = dp.doc_id
  LEFT JOIN public.pipeline_events pe ON i.doc_id = pe.doc_id
  WHERE i.created_at_utc BETWEEN start_date AND end_date;
  
  RETURN result;
END;
$$;