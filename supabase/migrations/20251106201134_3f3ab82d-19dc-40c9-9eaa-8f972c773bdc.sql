-- Recréer la fonction avec search_path sécurisé
DROP FUNCTION IF EXISTS public.get_pipeline_stats(INTEGER);

CREATE OR REPLACE FUNCTION public.get_pipeline_stats(
  last_n_docs INTEGER DEFAULT 50
)
RETURNS TABLE (
  total_docs BIGINT,
  success_rate NUMERIC,
  avg_runtime_ms NUMERIC,
  low_confidence_rate NUMERIC,
  critical_urgency_count BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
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