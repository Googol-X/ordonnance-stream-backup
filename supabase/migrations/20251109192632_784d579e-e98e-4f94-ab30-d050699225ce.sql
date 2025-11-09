-- CORRECTION DES FONCTIONS SECURITY DEFINER
-- Passage en SECURITY INVOKER pour respecter les RLS policies de l'utilisateur

-- ============================================================================
-- FONCTIONS À CONVERTIR EN SECURITY INVOKER
-- ============================================================================

-- 1. get_pipeline_stats - Doit respecter les RLS de l'utilisateur
DROP FUNCTION IF EXISTS public.get_pipeline_stats(integer);

CREATE OR REPLACE FUNCTION public.get_pipeline_stats(last_n_docs integer DEFAULT 50)
RETURNS TABLE(
  total_docs bigint,
  success_rate numeric,
  avg_runtime_ms numeric,
  low_confidence_rate numeric,
  critical_urgency_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path TO 'public'
AS $$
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
$$;

-- 2. calculate_kpis - Doit respecter les RLS de l'utilisateur
DROP FUNCTION IF EXISTS public.calculate_kpis(timestamp with time zone, timestamp with time zone);

CREATE OR REPLACE FUNCTION public.calculate_kpis(start_date timestamp with time zone, end_date timestamp with time zone)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path TO 'public'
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

-- 3. cleanup_old_realtime_ingestions - Doit respecter les RLS de l'utilisateur
DROP FUNCTION IF EXISTS public.cleanup_old_realtime_ingestions();

CREATE OR REPLACE FUNCTION public.cleanup_old_realtime_ingestions()
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public'
AS $$
BEGIN
  DELETE FROM public.realtime_ingestions
  WHERE updated_at_utc < NOW() - INTERVAL '72 hours';
END;
$$;

-- 4. calculate_config_hash - Fonction pure, peut être SECURITY INVOKER
DROP FUNCTION IF EXISTS public.calculate_config_hash(jsonb);

CREATE OR REPLACE FUNCTION public.calculate_config_hash(snapshot jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SECURITY INVOKER
SET search_path TO 'public'
AS $$
DECLARE
  hash_input text;
BEGIN
  hash_input := snapshot::text;
  RETURN 'sha256:' || substr(md5(hash_input), 1, 16);
END;
$$;

-- ============================================================================
-- FONCTIONS QUI RESTENT EN SECURITY DEFINER (nécessaire pour leur fonctionnement)
-- ============================================================================

-- has_role DOIT rester en SECURITY DEFINER pour bypasser les RLS lors de la vérification
-- update_patients_updated_at et update_pilot_runs_updated_at sont des triggers et peuvent rester SECURITY DEFINER

-- ============================================================================
-- GRANTS POUR AUTHENTICATED
-- ============================================================================

-- Donner l'accès en lecture aux utilisateurs authentifiés
GRANT EXECUTE ON FUNCTION public.get_pipeline_stats(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.calculate_kpis(timestamp with time zone, timestamp with time zone) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.calculate_config_hash(jsonb) TO authenticated;

-- cleanup_old_realtime_ingestions ne devrait être accessible qu'aux admins via service_role
REVOKE EXECUTE ON FUNCTION public.cleanup_old_realtime_ingestions() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.cleanup_old_realtime_ingestions() FROM authenticated;

COMMENT ON FUNCTION public.get_pipeline_stats IS 'SECURITY INVOKER - Respecte les RLS de l''utilisateur appelant';
COMMENT ON FUNCTION public.calculate_kpis IS 'SECURITY INVOKER - Respecte les RLS de l''utilisateur appelant';
COMMENT ON FUNCTION public.cleanup_old_realtime_ingestions IS 'SECURITY INVOKER - Accessible uniquement via service_role';
COMMENT ON FUNCTION public.calculate_config_hash IS 'SECURITY INVOKER - Fonction pure de calcul de hash';
COMMENT ON FUNCTION public.has_role IS 'SECURITY DEFINER - Nécessaire pour bypasser RLS lors des vérifications de rôle';