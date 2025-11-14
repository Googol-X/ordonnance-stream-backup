-- Fix calculate_kpis to allow service role access
CREATE OR REPLACE FUNCTION public.calculate_kpis(start_date timestamp with time zone, end_date timestamp with time zone)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  result JSONB;
  total_pipeline_runs INTEGER;
  timeout_count INTEGER;
BEGIN
  -- SECURITY: Require admin role OR service role (auth.uid() IS NULL means service role)
  IF auth.uid() IS NOT NULL AND NOT has_role(auth.uid(), 'admin') THEN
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