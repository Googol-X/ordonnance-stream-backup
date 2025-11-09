-- ============================================
-- CORRECTION DES VUES SECURITY DEFINER
-- ============================================

-- Les vues KPIs doivent utiliser SECURITY INVOKER
-- pour respecter les RLS policies de l'utilisateur appelant

-- 1. Recréer realtime_kpis avec SECURITY INVOKER
DROP VIEW IF EXISTS public.realtime_kpis;
CREATE VIEW public.realtime_kpis
WITH (security_invoker = true)
AS
SELECT
  COUNT(DISTINCT i.doc_id) as total_documents,
  COUNT(DISTINCT dp.doc_id) as total_dossiers_patient,
  ROUND(AVG(i.confidence_global)::NUMERIC, 3) as avg_confidence_global,
  ROUND(MIN(i.confidence_global)::NUMERIC, 3) as min_confidence,
  ROUND(MAX(i.confidence_global)::NUMERIC, 3) as max_confidence,
  ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY i.confidence_global)::NUMERIC, 3) as median_confidence,
  COUNT(DISTINCT CASE WHEN pe.step = 'pipeline_complete' AND pe.status = 'SUCCESS' THEN pe.doc_id END) as pipeline_success,
  COUNT(DISTINCT CASE WHEN pe.step = 'pipeline_failed' THEN pe.doc_id END) as pipeline_failed,
  ROUND(AVG(CASE WHEN pe.step = 'pipeline_complete' THEN pe.runtime_ms END)::NUMERIC, 0) as avg_total_runtime_ms,
  ROUND(AVG(CAST(pt.stats_json->>'nb_tests_valides' AS INTEGER))::NUMERIC, 1) as avg_tests_extraits,
  ROUND(AVG(CAST(pt.stats_json->>'nb_low_confidence' AS INTEGER))::NUMERIC, 1) as avg_low_confidence,
  COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U1') as urgence_u1_count,
  COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U2') as urgence_u2_count,
  COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U3') as urgence_u3_count,
  COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U0') as urgence_u0_count
FROM public.ingestions i
LEFT JOIN public.dossiers_patient dp ON i.doc_id = dp.doc_id
LEFT JOIN public.parsed_tests pt ON i.doc_id = pt.doc_id
LEFT JOIN public.rules_outputs ro ON i.doc_id = ro.doc_id
LEFT JOIN public.pipeline_events pe ON i.doc_id = pe.doc_id;

-- 2. Recréer realtime_kpis_extended avec SECURITY INVOKER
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
  ROUND(PERCENTILE_CONT(0.50) WITHIN GROUP (ORDER BY i.confidence_global)::NUMERIC, 3) as median_confidence,
  COUNT(DISTINCT CASE WHEN pe.step = 'pipeline_complete' AND pe.status = 'SUCCESS' THEN pe.doc_id END) as pipeline_success,
  COUNT(DISTINCT CASE WHEN pe.step = 'pipeline_failed' THEN pe.doc_id END) as pipeline_failed,
  ROUND(AVG(CASE WHEN pe.step = 'pipeline_complete' THEN pe.runtime_ms END)::NUMERIC, 0) as avg_total_runtime_ms,
  ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY CASE WHEN pe.step = 'pipeline_complete' THEN pe.runtime_ms END)::NUMERIC, 0) as p95_runtime_ms,
  ROUND(PERCENTILE_CONT(0.99) WITHIN GROUP (ORDER BY CASE WHEN pe.step = 'pipeline_complete' THEN pe.runtime_ms END)::NUMERIC, 0) as p99_runtime_ms,
  COUNT(DISTINCT CASE WHEN pe._sanitized = true THEN pe.doc_id END) as sanitized_logs_count,
  SUM(COALESCE(pe._redactions, 0))::BIGINT as total_redactions,
  ROUND((COUNT(DISTINCT CASE WHEN pe._sanitized = true THEN pe.doc_id END)::NUMERIC / NULLIF(COUNT(DISTINCT i.doc_id), 0)) * 100, 2) as sanitization_rate_pct,
  COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U1') as urgence_u1_count,
  COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U2') as urgence_u2_count,
  COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U3') as urgence_u3_count,
  COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U0') as urgence_u0_count
FROM public.ingestions i
LEFT JOIN public.dossiers_patient dp ON i.doc_id = dp.doc_id
LEFT JOIN public.rules_outputs ro ON i.doc_id = ro.doc_id
LEFT JOIN public.pipeline_events pe ON i.doc_id = pe.doc_id;

-- 3. Recréer realtime_kpis_v2 avec SECURITY INVOKER
DROP VIEW IF EXISTS public.realtime_kpis_v2;
CREATE VIEW public.realtime_kpis_v2
WITH (security_invoker = true)
AS
SELECT
  DATE_TRUNC('minute', pe.created_at_utc) as ts_minute,
  COUNT(DISTINCT i.doc_id) as volume_docs,
  ROUND(AVG(i.confidence_global)::NUMERIC, 3) as avg_confidence_global,
  ROUND((COUNT(DISTINCT CASE WHEN pe.step = 'pipeline_complete' AND pe.status = 'SUCCESS' THEN pe.doc_id END)::NUMERIC / NULLIF(COUNT(DISTINCT i.doc_id), 0)) * 100, 2) as pass_rate_pct,
  ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY CASE WHEN pe.step = 'pipeline_complete' THEN pe.runtime_ms END)::NUMERIC, 0) as latency_p95_ms,
  jsonb_build_object(
    'U1', COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U1'),
    'U2', COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U2'),
    'U3', COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U3'),
    'U0', COUNT(*) FILTER (WHERE CAST(ro.urgence_json->>'niveau' AS TEXT) = 'U0')
  ) as repartition_urgence,
  jsonb_build_object(
    'ocr', COUNT(*) FILTER (WHERE pe.step = 'ocr' AND pe.status = 'ERROR'),
    'parsing', COUNT(*) FILTER (WHERE pe.step = 'parsing' AND pe.status = 'ERROR'),
    'rules', COUNT(*) FILTER (WHERE pe.step = 'rules' AND pe.status = 'ERROR')
  ) as error_rate_par_step,
  COUNT(DISTINCT nl.notification_id) FILTER (WHERE nl.statut = 'SENT') as notifications_sent,
  COUNT(DISTINCT nl.notification_id) FILTER (WHERE nl.statut = 'FAILED') as notifications_failed
FROM public.pipeline_events pe
LEFT JOIN public.ingestions i ON pe.doc_id = i.doc_id
LEFT JOIN public.rules_outputs ro ON pe.doc_id = ro.doc_id
LEFT JOIN public.notifications_log nl ON pe.doc_id = nl.doc_id
GROUP BY ts_minute
ORDER BY ts_minute DESC;