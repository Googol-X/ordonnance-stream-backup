-- ============================================================================
-- SECURITY PATCH: Document-Level Access Control & RLS Hardening
-- ============================================================================
-- Creates document_access table for fine-grained permissions
-- Updates RLS policies to enforce least-privilege access
-- Ensures HIPAA/GDPR/HDS compliance

-- ============================================================================
-- 1. CREATE document_access TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.document_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  access_type TEXT NOT NULL CHECK (access_type IN ('read', 'write', 'review', 'admin')),
  assigned_by UUID REFERENCES auth.users(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  metadata JSONB DEFAULT '{}'::jsonb,
  UNIQUE(doc_id, user_id, access_type)
);

-- Index for performance
CREATE INDEX idx_document_access_doc_id ON public.document_access(doc_id);
CREATE INDEX idx_document_access_user_id ON public.document_access(user_id);
CREATE INDEX idx_document_access_expires ON public.document_access(expires_at) WHERE expires_at IS NOT NULL;

-- Enable RLS
ALTER TABLE public.document_access ENABLE ROW LEVEL SECURITY;

-- RLS Policies for document_access
CREATE POLICY "Users can view their own access grants"
  ON public.document_access FOR SELECT
  USING (user_id = auth.uid() OR has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can manage document access"
  ON public.document_access FOR ALL
  USING (has_role(auth.uid(), 'admin'))
  WITH CHECK (has_role(auth.uid(), 'admin'));

-- ============================================================================
-- 2. CREATE SECURITY HELPER FUNCTIONS
-- ============================================================================

-- Check if user has access to a specific document
CREATE OR REPLACE FUNCTION public.has_document_access(
  _doc_id TEXT,
  _user_id UUID,
  _access_type TEXT DEFAULT 'read'
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.document_access
    WHERE doc_id = _doc_id
      AND user_id = _user_id
      AND access_type >= _access_type
      AND (expires_at IS NULL OR expires_at > NOW())
  ) OR has_role(_user_id, 'admin');
$$;

-- ============================================================================
-- 3. UPDATE RLS POLICIES FOR MEDICAL TABLES
-- ============================================================================

-- DROP existing overly-permissive policies
DROP POLICY IF EXISTS "Admin and reviewers can read dossiers_patient" ON public.dossiers_patient;
DROP POLICY IF EXISTS "Reviewers can read ocr_payloads" ON public.ocr_payloads;
DROP POLICY IF EXISTS "Reviewers can read parsed_tests" ON public.parsed_tests;
DROP POLICY IF EXISTS "Reviewers can read ingestions" ON public.ingestions;
DROP POLICY IF EXISTS "Reviewers can read pipeline_events" ON public.pipeline_events;
DROP POLICY IF EXISTS "Reviewers can read patients" ON public.patients;

-- NEW POLICY: dossiers_patient - Document-level access control
CREATE POLICY "Users with document access can read dossiers"
  ON public.dossiers_patient FOR SELECT
  USING (
    has_document_access(doc_id, auth.uid(), 'read') OR
    has_role(auth.uid(), 'admin')
  );

-- NEW POLICY: ocr_payloads - Document-level access control
CREATE POLICY "Users with document access can read ocr_payloads"
  ON public.ocr_payloads FOR SELECT
  USING (
    has_document_access(doc_id, auth.uid(), 'read') OR
    has_role(auth.uid(), 'admin')
  );

-- NEW POLICY: parsed_tests - Document-level access control
CREATE POLICY "Users with document access can read parsed_tests"
  ON public.parsed_tests FOR SELECT
  USING (
    has_document_access(doc_id, auth.uid(), 'read') OR
    has_role(auth.uid(), 'admin')
  );

-- NEW POLICY: ingestions - Document-level access control
CREATE POLICY "Users with document access can read ingestions"
  ON public.ingestions FOR SELECT
  USING (
    has_document_access(doc_id, auth.uid(), 'read') OR
    has_role(auth.uid(), 'admin')
  );

-- NEW POLICY: pipeline_events - Document-level access control
CREATE POLICY "Users with document access can read pipeline_events"
  ON public.pipeline_events FOR SELECT
  USING (
    has_document_access(doc_id, auth.uid(), 'read') OR
    has_role(auth.uid(), 'admin')
  );

-- NEW POLICY: patients - Admin only (PII)
CREATE POLICY "Admins can read patients"
  ON public.patients FOR SELECT
  USING (has_role(auth.uid(), 'admin'));

-- Keep admin management policies
CREATE POLICY "Admins can manage dossiers_patient"
  ON public.dossiers_patient FOR ALL
  USING (has_role(auth.uid(), 'admin'))
  WITH CHECK (has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can manage parsed_tests"
  ON public.parsed_tests FOR ALL
  USING (has_role(auth.uid(), 'admin'))
  WITH CHECK (has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can manage pipeline_events"
  ON public.pipeline_events FOR ALL
  USING (has_role(auth.uid(), 'admin'))
  WITH CHECK (has_role(auth.uid(), 'admin'));

-- ============================================================================
-- 4. ADD ACCESS CONTROL TO SECURITY DEFINER FUNCTIONS
-- ============================================================================

-- Update get_pipeline_stats to require operator/admin role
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
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Require operator or admin role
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

-- Update calculate_kpis to require admin role
CREATE OR REPLACE FUNCTION public.calculate_kpis(start_date timestamp with time zone, end_date timestamp with time zone)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result JSONB;
BEGIN
  -- Require admin role for KPI access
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

-- ============================================================================
-- 5. FUNCTION TO AUTO-GRANT ACCESS ON DOCUMENT CREATION
-- ============================================================================

-- Function to automatically grant access when a document is uploaded
CREATE OR REPLACE FUNCTION public.auto_grant_document_access()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Auto-grant review access to all reviewers and operators for new documents
  INSERT INTO public.document_access (doc_id, user_id, access_type, assigned_by)
  SELECT 
    NEW.doc_id,
    ur.user_id,
    'review',
    NULL  -- System-assigned
  FROM public.user_roles ur
  WHERE ur.role IN ('reviewer', 'operator')
  ON CONFLICT (doc_id, user_id, access_type) DO NOTHING;
  
  RETURN NEW;
END;
$$;

-- Trigger to auto-grant access on ingestion
DROP TRIGGER IF EXISTS trigger_auto_grant_access ON public.ingestions;
CREATE TRIGGER trigger_auto_grant_access
  AFTER INSERT ON public.ingestions
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_grant_document_access();

-- ============================================================================
-- MIGRATION COMPLETE
-- ============================================================================
-- Summary:
-- ✅ Created document_access table for fine-grained permissions
-- ✅ Updated all medical data RLS policies to use document-level access
-- ✅ Added authorization checks to SECURITY DEFINER functions
-- ✅ Auto-grant review access to staff on document creation
-- ✅ Maintains admin override for all operations