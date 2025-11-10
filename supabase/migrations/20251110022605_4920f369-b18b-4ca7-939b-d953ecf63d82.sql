-- ============================================================================
-- FIX: SECURITY DEFINER VIEW - Fix realtime_kpis_v2
-- ============================================================================
-- This migration fixes the realtime_kpis_v2 view by recreating it with
-- security_invoker = true and restricting access to admins and operators

-- Drop existing view
DROP VIEW IF EXISTS public.realtime_kpis_v2;

-- Recreate realtime_kpis_v2 with security_invoker = true
-- This view provides real-time KPI metrics and should only be accessible
-- to admins and operators
CREATE VIEW public.realtime_kpis_v2
WITH (security_invoker = true)
AS
WITH latest_events AS (
  SELECT DISTINCT ON (doc_id)
    event_id,
    doc_id,
    step,
    status,
    severity,
    payload_json,
    runtime_ms,
    error_message,
    created_at_utc,
    _sanitized,
    _redactions,
    _env,
    _ts
  FROM pipeline_events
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
    ROUND(AVG((pt.stats_json->>'nb_tests_valides')::INTEGER), 1) AS avg_tests_extraits,
    ROUND(AVG((pt.stats_json->>'nb_low_confidence')::INTEGER), 1) AS avg_low_confidence,
    COUNT(*) FILTER (WHERE le.step = 'pipeline_complete' AND le.status = 'SUCCESS') AS pipeline_success,
    COUNT(*) FILTER (WHERE le.step = 'pipeline_failed') AS pipeline_failed,
    COUNT(*) FILTER (WHERE le.step = 'pipeline_failed' 
                      AND (le.error_message ILIKE '%timeout%' OR le.error_message = 'PIPELINE_TIMEOUT')) AS timeout_count,
    COUNT(*) FILTER (WHERE le.step = 'pipeline_complete' OR le.step = 'pipeline_failed') AS total_runs,
    ROUND(AVG(CASE WHEN le.step = 'pipeline_complete' THEN le.runtime_ms END), 0) AS avg_total_runtime_ms,
    ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY 
      CASE WHEN le.step = 'pipeline_complete' THEN le.runtime_ms END)::NUMERIC, 0) AS p95_runtime_ms,
    COUNT(*) FILTER (WHERE ro.urgence_json->>'niveau' = 'U1') AS urgence_u1_count,
    COUNT(*) FILTER (WHERE ro.urgence_json->>'niveau' = 'U2') AS urgence_u2_count,
    COUNT(*) FILTER (WHERE ro.urgence_json->>'niveau' = 'U3') AS urgence_u3_count,
    COUNT(*) FILTER (WHERE ro.urgence_json->>'niveau' = 'U0') AS urgence_u0_count
  FROM ingestions i
  LEFT JOIN parsed_tests pt ON i.doc_id = pt.doc_id
  LEFT JOIN rules_outputs ro ON i.doc_id = ro.doc_id
  LEFT JOIN dossiers_patient dp ON i.doc_id = dp.doc_id
  LEFT JOIN latest_events le ON i.doc_id = le.doc_id
)
SELECT 
  total_documents,
  total_dossiers_patient,
  avg_confidence_global,
  min_confidence,
  max_confidence,
  median_confidence,
  avg_tests_extraits,
  avg_low_confidence,
  pipeline_success,
  pipeline_failed,
  timeout_count,
  total_runs,
  avg_total_runtime_ms,
  p95_runtime_ms,
  urgence_u1_count,
  urgence_u2_count,
  urgence_u3_count,
  urgence_u0_count,
  ROUND((timeout_count::NUMERIC / NULLIF(total_runs, 0)::NUMERIC) * 100, 2) AS pipeline_timeout_rate
FROM aggregated_data
WHERE 
  -- Only admins and operators can view real-time KPIs
  has_role(auth.uid(), 'admin'::app_role)
  OR has_role(auth.uid(), 'operator'::app_role);

-- Grant appropriate permissions
GRANT SELECT ON public.realtime_kpis_v2 TO authenticated;

-- Add comment
COMMENT ON VIEW public.realtime_kpis_v2 IS 'Real-time KPI metrics view with security_invoker enabled. Access restricted to admins and operators.';