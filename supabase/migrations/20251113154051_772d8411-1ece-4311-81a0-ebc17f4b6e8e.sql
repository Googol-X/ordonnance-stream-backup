-- ============================================================================
-- FIX: SECURITY DEFINER VIEWS - Add security_invoker to remaining views
-- ============================================================================
-- This migration fixes the remaining views by adding security_invoker = true
-- to hds_kpis_ocr_summary and realtime_kpis_extended

-- Drop and recreate hds_kpis_ocr_summary with security_invoker = true
DROP VIEW IF EXISTS public.hds_kpis_ocr_summary;

CREATE VIEW public.hds_kpis_ocr_summary
WITH (security_invoker = true)
AS
SELECT 
  month_period, 
  provider, 
  document_count, 
  free_tier_remaining, 
  cost_usd,
  ROUND((document_count::NUMERIC / 1000) * 100, 1) as usage_percentage,
  CASE 
    WHEN document_count < 800 THEN 'OK'
    WHEN document_count < 900 THEN 'WARNING'
    WHEN document_count < 1000 THEN 'CRITICAL'
    ELSE 'EXCEEDED'
  END as status,
  last_alert_threshold, 
  updated_at_utc
FROM public.ocr_usage_tracking
WHERE month_period = DATE_TRUNC('month', NOW())::DATE;

COMMENT ON VIEW public.hds_kpis_ocr_summary IS 'HDS: Vue synthétique du monitoring de coûts OCR - Accès via RLS';

-- Drop and recreate realtime_kpis_extended with security_invoker = true
DROP VIEW IF EXISTS public.realtime_kpis_extended;

CREATE VIEW public.realtime_kpis_extended
WITH (security_invoker = true)
AS
SELECT 
  COUNT(DISTINCT i.doc_id) as total_documents,
  COUNT(DISTINCT dp.doc_id) as total_dossiers,
  ROUND(AVG(i.confidence_global)::NUMERIC, 3) as avg_confidence_global,
  ROUND(MIN(i.confidence_global)::NUMERIC, 3) as min_confidence,
  ROUND(MAX(i.confidence_global)::NUMERIC, 3) as max_confidence,
  ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY i.confidence_global)::NUMERIC, 3) as median_confidence,
  COUNT(DISTINCT CASE WHEN pe.step = 'pipeline_complete' AND pe.status = 'SUCCESS' THEN pe.doc_id END) as pipeline_success,
  COUNT(DISTINCT CASE WHEN pe.step = 'pipeline_failed' THEN pe.doc_id END) as pipeline_failed,
  ROUND(AVG(CASE WHEN pe.step = 'pipeline_complete' THEN pe.runtime_ms END)::NUMERIC, 0) as avg_total_runtime_ms,
  ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY CASE WHEN pe.step = 'pipeline_complete' THEN pe.runtime_ms END)::NUMERIC, 0) as p95_runtime_ms,
  ROUND(PERCENTILE_CONT(0.99) WITHIN GROUP (ORDER BY CASE WHEN pe.step = 'pipeline_complete' THEN pe.runtime_ms END)::NUMERIC, 0) as p99_runtime_ms,
  COUNT(*) FILTER (WHERE pe._sanitized = true) as sanitized_logs_count,
  SUM(pe._redactions) as total_redactions,
  ROUND((COUNT(*) FILTER (WHERE pe._sanitized = true)::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 2) as sanitization_rate_pct,
  COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U1') as urgence_u1_count,
  COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U2') as urgence_u2_count,
  COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U3') as urgence_u3_count,
  COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U0') as urgence_u0_count
FROM public.ingestions i
LEFT JOIN public.dossiers_patient dp ON i.doc_id = dp.doc_id
LEFT JOIN public.pipeline_events pe ON i.doc_id = pe.doc_id
LEFT JOIN public.rules_outputs ro ON i.doc_id = ro.doc_id
WHERE i.created_at_utc >= NOW() - INTERVAL '24 hours';

COMMENT ON VIEW public.realtime_kpis_extended IS 'KPIs temps réel enrichis avec sanitation PII et distribution urgences - Accès via RLS';