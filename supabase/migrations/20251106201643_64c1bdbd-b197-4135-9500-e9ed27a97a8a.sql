-- Supprimer la vue existante et la recréer sans SECURITY DEFINER
DROP VIEW IF EXISTS public.realtime_kpis;

-- Recréer la vue sans SECURITY DEFINER (vue normale)
CREATE VIEW public.realtime_kpis AS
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