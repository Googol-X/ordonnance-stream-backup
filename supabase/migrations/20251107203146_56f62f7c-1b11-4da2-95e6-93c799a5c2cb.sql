-- Migration: Ajout champs sanitation PII et table QA
-- Créée le: 2025-11-07

-- 1. Ajout des champs de sanitation dans pipeline_events
ALTER TABLE public.pipeline_events 
  ADD COLUMN IF NOT EXISTS _sanitized BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS _redactions INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS _env TEXT,
  ADD COLUMN IF NOT EXISTS _ts TIMESTAMP WITH TIME ZONE DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_pipeline_events_sanitized ON public.pipeline_events(_sanitized);
CREATE INDEX IF NOT EXISTS idx_pipeline_events_env ON public.pipeline_events(_env);

-- 2. Table qa_batch_reports: rapports de qualification par lot
CREATE TABLE IF NOT EXISTS public.qa_batch_reports (
  report_id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  batch_name TEXT NOT NULL,
  environment TEXT NOT NULL DEFAULT 'PREPROD',
  total_docs INTEGER NOT NULL DEFAULT 0,
  processed_docs INTEGER NOT NULL DEFAULT 0,
  failed_docs INTEGER NOT NULL DEFAULT 0,
  avg_latency_ms NUMERIC,
  avg_confidence NUMERIC,
  avg_tests_extracted NUMERIC,
  avg_consignes_count NUMERIC,
  pii_sanitized_pct NUMERIC,
  urgence_distribution JSONB DEFAULT '{}',
  results_json JSONB DEFAULT '[]',
  created_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  finished_at_utc TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_qa_batch_environment ON public.qa_batch_reports(environment);
CREATE INDEX IF NOT EXISTS idx_qa_batch_created ON public.qa_batch_reports(created_at_utc DESC);

-- RLS pour qa_batch_reports
ALTER TABLE public.qa_batch_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin can manage qa_batch_reports"
  ON public.qa_batch_reports FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Operators can read qa_batch_reports"
  ON public.qa_batch_reports FOR SELECT
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operator'::app_role) OR has_role(auth.uid(), 'reviewer'::app_role));

-- 3. Vue pour KPIs temps réel enrichis
CREATE OR REPLACE VIEW public.realtime_kpis_extended AS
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

COMMENT ON VIEW public.realtime_kpis_extended IS 'KPIs temps réel enrichis avec sanitation PII et distribution urgences';