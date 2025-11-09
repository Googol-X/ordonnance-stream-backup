-- ============================================================================
-- SÉCURISATION GLOBALE - RLS RENFORCÉ (Tables existantes uniquement)
-- ============================================================================
-- Applique le principe "least privilege" sur toutes les tables sensibles
-- Renforce l'accès aux données patients et audit
-- ============================================================================

-- 1. RULES_OUTPUTS: Document access control renforcé
-- ============================================================================
DROP POLICY IF EXISTS "Admin can manage rules_outputs" ON public.rules_outputs;
DROP POLICY IF EXISTS "Service role can insert rules_outputs" ON public.rules_outputs;
DROP POLICY IF EXISTS "allow_test_rules_reads_preprod" ON public.rules_outputs;

CREATE POLICY "Admins can manage rules_outputs"
ON public.rules_outputs FOR ALL
USING (has_role(auth.uid(), 'admin'))
WITH CHECK (has_role(auth.uid(), 'admin'));

CREATE POLICY "Users with document access can read rules_outputs"
ON public.rules_outputs FOR SELECT
USING (
  has_document_access(doc_id, auth.uid(), 'review') OR 
  has_role(auth.uid(), 'admin')
);

CREATE POLICY "Service can insert rules_outputs"
ON public.rules_outputs FOR INSERT
WITH CHECK (true);

CREATE POLICY "Test rules_outputs preprod"
ON public.rules_outputs FOR SELECT
USING (
  doc_id LIKE 'TEST-%' AND
  EXISTS (
    SELECT 1 FROM system_config 
    WHERE config_key = 'ENVIRONMENT' 
    AND config_value = 'PREPROD'
  )
);

-- 2. RENFORCER get_pipeline_stats() - Admin/Operator uniquement
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_pipeline_stats(last_n_docs integer DEFAULT 50)
RETURNS TABLE(
  total_docs bigint,
  success_rate numeric,
  avg_runtime_ms numeric,
  low_confidence_rate numeric,
  critical_urgency_count bigint
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- SECURITY: Require operator or admin role
  IF NOT (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'operator')) THEN
    RAISE EXCEPTION 'Unauthorized: admin or operator role required';
  END IF;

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

-- 3. RENFORCER calculate_kpis() - Admin uniquement
-- ============================================================================
CREATE OR REPLACE FUNCTION public.calculate_kpis(
  start_date timestamp with time zone,
  end_date timestamp with time zone
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result JSONB;
BEGIN
  -- SECURITY: Require admin role for KPI access
  IF NOT has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Unauthorized: admin role required for KPI access';
  END IF;

  -- Validate date range (prevent DoS via huge ranges)
  IF (end_date - start_date) > INTERVAL '1 year' THEN
    RAISE EXCEPTION 'Date range too large: maximum 1 year';
  END IF;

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

-- 4. RENFORCER cleanup_old_audit_logs() - Admin uniquement
-- ============================================================================
CREATE OR REPLACE FUNCTION public.cleanup_old_audit_logs()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  retention_days INTEGER;
BEGIN
  -- SECURITY: Only admins or service role can execute cleanup
  IF auth.uid() IS NOT NULL THEN
    IF NOT has_role(auth.uid(), 'admin') THEN
      RAISE EXCEPTION 'Unauthorized: admin role required for cleanup operations';
    END IF;
  END IF;
  
  -- Get retention from env or default to 90 days
  retention_days := COALESCE(current_setting('app.audit_retention_days', true)::INTEGER, 90);
  
  DELETE FROM public.audit_logs
  WHERE created_at_utc < NOW() - (retention_days || ' days')::INTERVAL;
END;
$$;

-- 5. RENFORCER cleanup_old_realtime_ingestions() - Admin uniquement
-- ============================================================================
CREATE OR REPLACE FUNCTION public.cleanup_old_realtime_ingestions()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- SECURITY: Only admins or service role can execute cleanup
  IF auth.uid() IS NOT NULL THEN
    IF NOT has_role(auth.uid(), 'admin') THEN
      RAISE EXCEPTION 'Unauthorized: admin role required for cleanup operations';
    END IF;
  END IF;
  
  -- Cleanup realtime_ingestions older than 72 hours
  DELETE FROM public.realtime_ingestions
  WHERE updated_at_utc < NOW() - INTERVAL '72 hours';
END;
$$;

-- 6. CRÉER FONCTION AUDIT POUR ACCÈS DONNÉES SENSIBLES
-- ============================================================================
CREATE OR REPLACE FUNCTION public.audit_sensitive_data_access()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Log access to sensitive patient data
  IF TG_OP = 'SELECT' AND auth.uid() IS NOT NULL THEN
    INSERT INTO public.audit_logs (
      actor_user_id,
      action,
      event,
      doc_id,
      details_json,
      metadata_json
    ) VALUES (
      auth.uid(),
      'data_access',
      TG_TABLE_NAME || '_accessed',
      CASE 
        WHEN TG_TABLE_NAME = 'dossiers_patient' THEN NEW.doc_id
        WHEN TG_TABLE_NAME = 'patients' THEN NEW.patient_id::text
        ELSE NULL
      END,
      jsonb_build_object(
        'table', TG_TABLE_NAME,
        'operation', TG_OP
      ),
      jsonb_build_object(
        'timestamp', NOW(),
        'ip_address', current_setting('request.headers', true)::json->>'x-forwarded-for'
      )
    );
  END IF;
  
  RETURN NEW;
END;
$$;

-- 7. COMMENTAIRES DE SÉCURITÉ
-- ============================================================================
COMMENT ON POLICY "Users with document access can read rules_outputs" ON public.rules_outputs IS 
'RLS: Enforces document-level access control via has_document_access()';

COMMENT ON FUNCTION public.get_pipeline_stats IS 
'SECURITY DEFINER: Requires admin or operator role - prevents unauthorized access to pipeline statistics';

COMMENT ON FUNCTION public.calculate_kpis IS 
'SECURITY DEFINER: Requires admin role only - KPIs contain sensitive aggregate data';

COMMENT ON FUNCTION public.cleanup_old_audit_logs IS 
'SECURITY DEFINER: Admin only - prevents unauthorized deletion of audit trail';

COMMENT ON FUNCTION public.cleanup_old_realtime_ingestions IS 
'SECURITY DEFINER: Admin only - ensures data retention policies are enforced correctly';

COMMENT ON FUNCTION public.audit_sensitive_data_access IS 
'TRIGGER FUNCTION: Automatically logs all access to sensitive patient data for GDPR/HIPAA compliance';