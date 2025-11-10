-- ============================================
-- MIGRATION: Stabilisation Pipeline & Préparation HDS (CORRIGÉ)
-- ============================================

-- ÉTAPE 1: Sécurisation system_alerts
-- Modifier la policy service pour restreindre les types autorisés
DROP POLICY IF EXISTS "Service can insert system_alerts" ON public.system_alerts;

CREATE POLICY "Service can insert system_alerts"
ON public.system_alerts
FOR INSERT
WITH CHECK (
  alert_type IN (
    'slow_processing',
    'low_confidence_spike', 
    'parsing_recurring_errors',
    'critical_urgency',
    'pipeline_timeout',
    'ocr_failure',
    'rate_limit_exceeded',
    'circuit_breaker_open'
  )
);

-- Fonction de cleanup des vieilles alertes
CREATE OR REPLACE FUNCTION public.cleanup_old_alerts()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rows_updated INTEGER;
BEGIN
  -- SECURITY: Seulement admin ou service role
  IF auth.uid() IS NOT NULL THEN
    IF NOT has_role(auth.uid(), 'admin') THEN
      RAISE EXCEPTION 'Unauthorized: admin role required for cleanup operations';
    END IF;
  END IF;
  
  -- Résoudre automatiquement les alertes >7 jours non résolues
  UPDATE public.system_alerts
  SET 
    resolved = true,
    resolved_at_utc = NOW(),
    metadata_json = metadata_json || jsonb_build_object(
      'auto_resolved', true,
      'auto_resolved_reason', 'Older than 7 days',
      'auto_resolved_at', NOW()
    )
  WHERE resolved = false
    AND created_at_utc < NOW() - INTERVAL '7 days';
  
  GET DIAGNOSTICS rows_updated = ROW_COUNT;
  
  RETURN rows_updated;
END;
$$;

-- ÉTAPE 2: Enrichir calculate_kpis() avec métriques timeout
DROP FUNCTION IF EXISTS public.calculate_kpis(timestamp with time zone, timestamp with time zone);

CREATE OR REPLACE FUNCTION public.calculate_kpis(start_date timestamp with time zone, end_date timestamp with time zone)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result JSONB;
  total_pipeline_runs INTEGER;
  timeout_count INTEGER;
BEGIN
  -- SECURITY: Require admin role for KPI access
  IF NOT has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Unauthorized: admin role required for KPI access';
  END IF;

  -- Validate date range (prevent DoS via huge ranges)
  IF (end_date - start_date) > INTERVAL '1 year' THEN
    RAISE EXCEPTION 'Date range too large: maximum 1 year';
  END IF;

  -- Count pipeline runs and timeouts
  SELECT 
    COUNT(DISTINCT CASE WHEN step = 'pipeline_complete' OR step = 'pipeline_failed' THEN doc_id END),
    COUNT(DISTINCT CASE WHEN step = 'pipeline_failed' AND (error_message ILIKE '%timeout%' OR error_message = 'PIPELINE_TIMEOUT') THEN doc_id END)
  INTO total_pipeline_runs, timeout_count
  FROM public.pipeline_events
  WHERE created_at_utc BETWEEN start_date AND end_date;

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
      'timeout_count', timeout_count,
      'timeout_rate', ROUND((timeout_count::NUMERIC / NULLIF(total_pipeline_runs, 0)) * 100, 2),
      'avg_runtime_ms', ROUND(AVG(CASE WHEN pe.step = 'pipeline_complete' THEN pe.runtime_ms END)::NUMERIC, 0),
      'p95_runtime_ms', ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY CASE WHEN pe.step = 'pipeline_complete' THEN pe.runtime_ms END)::NUMERIC, 0),
      'timeouts_by_step', (
        SELECT jsonb_object_agg(step, count)
        FROM (
          SELECT 
            CASE 
              WHEN error_message ILIKE '%parse-prescription%' THEN 'parsing'
              WHEN error_message ILIKE '%apply-rules%' THEN 'rules'
              WHEN error_message ILIKE '%generate-patient-message%' THEN 'message'
              ELSE 'unknown'
            END as step,
            COUNT(*) as count
          FROM public.pipeline_events
          WHERE created_at_utc BETWEEN start_date AND end_date
            AND step = 'pipeline_failed'
            AND (error_message ILIKE '%timeout%' OR error_message = 'PIPELINE_TIMEOUT')
          GROUP BY 1
        ) timeout_steps
      )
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

-- ÉTAPE 3: Créer vue realtime_kpis_v2 avec métriques enrichies (CORRIGÉ)
DROP VIEW IF EXISTS public.realtime_kpis_v2;

CREATE VIEW public.realtime_kpis_v2 AS
WITH latest_events AS (
  SELECT DISTINCT ON (doc_id) *
  FROM public.pipeline_events
  ORDER BY doc_id, created_at_utc DESC
),
aggregated_data AS (
  SELECT
    COUNT(DISTINCT i.doc_id) AS total_documents,
    COUNT(DISTINCT dp.doc_id) AS total_dossiers_patient,
    ROUND(AVG(i.confidence_global)::NUMERIC, 3) AS avg_confidence_global,
    ROUND(MIN(i.confidence_global)::NUMERIC, 3) AS min_confidence,
    ROUND(MAX(i.confidence_global)::NUMERIC, 3) AS max_confidence,
    ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY i.confidence_global)::NUMERIC, 3) AS median_confidence,
    ROUND(AVG(CAST(pt.stats_json->>'nb_tests_valides' AS INTEGER))::NUMERIC, 1) AS avg_tests_extraits,
    ROUND(AVG(CAST(pt.stats_json->>'nb_low_confidence' AS INTEGER))::NUMERIC, 1) AS avg_low_confidence,
    COUNT(*) FILTER (WHERE le.step = 'pipeline_complete' AND le.status = 'SUCCESS') AS pipeline_success,
    COUNT(*) FILTER (WHERE le.step = 'pipeline_failed') AS pipeline_failed,
    COUNT(*) FILTER (WHERE le.step = 'pipeline_failed' AND (le.error_message ILIKE '%timeout%' OR le.error_message = 'PIPELINE_TIMEOUT')) AS timeout_count,
    COUNT(*) FILTER (WHERE le.step = 'pipeline_complete' OR le.step = 'pipeline_failed') AS total_runs,
    ROUND(AVG(CASE WHEN le.step = 'pipeline_complete' THEN le.runtime_ms END)::NUMERIC, 0) AS avg_total_runtime_ms,
    ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY CASE WHEN le.step = 'pipeline_complete' THEN le.runtime_ms END)::NUMERIC, 0) AS p95_runtime_ms,
    COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U1') AS urgence_u1_count,
    COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U2') AS urgence_u2_count,
    COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U3') AS urgence_u3_count,
    COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U0') AS urgence_u0_count
  FROM public.ingestions i
  LEFT JOIN public.parsed_tests pt ON i.doc_id = pt.doc_id
  LEFT JOIN public.rules_outputs ro ON i.doc_id = ro.doc_id
  LEFT JOIN public.dossiers_patient dp ON i.doc_id = dp.doc_id
  LEFT JOIN latest_events le ON i.doc_id = le.doc_id
)
SELECT
  *,
  ROUND((timeout_count::NUMERIC / NULLIF(total_runs, 0)) * 100, 2) AS pipeline_timeout_rate
FROM aggregated_data;

-- Grant permissions pour la vue
GRANT SELECT ON public.realtime_kpis_v2 TO authenticated;
GRANT SELECT ON public.realtime_kpis_v2 TO anon;

-- Index pour performance
CREATE INDEX IF NOT EXISTS idx_pipeline_events_timeout_lookup 
ON public.pipeline_events(step, error_message, created_at_utc) 
WHERE step = 'pipeline_failed';

CREATE INDEX IF NOT EXISTS idx_pipeline_events_doc_step 
ON public.pipeline_events(doc_id, step, created_at_utc DESC);

-- Commentaires de documentation
COMMENT ON FUNCTION public.cleanup_old_alerts() IS 'Auto-résout les alertes non résolues de plus de 7 jours. Nécessite rôle admin.';
COMMENT ON VIEW public.realtime_kpis_v2 IS 'Vue enrichie des KPIs incluant métriques de timeout et performance P95';
COMMENT ON COLUMN public.realtime_kpis_v2.pipeline_timeout_rate IS 'Pourcentage de pipelines ayant timeout (seuil critique: >5%)';
COMMENT ON COLUMN public.realtime_kpis_v2.p95_runtime_ms IS 'Durée P95 du pipeline (95% des runs sont plus rapides)';
COMMENT ON COLUMN public.realtime_kpis_v2.timeout_count IS 'Nombre total de timeouts détectés';