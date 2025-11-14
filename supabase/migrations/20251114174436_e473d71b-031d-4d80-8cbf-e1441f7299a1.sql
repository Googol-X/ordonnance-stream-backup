-- ============================================================
-- CANONICAL DOCUMENT INTAKE MODEL - RLS POLICIES
-- ============================================================

-- Enable RLS on all new tables
ALTER TABLE public.document_intake ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ocr_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parsing_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.urgency_evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_messages ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- DOCUMENT_INTAKE POLICIES
-- ============================================================

-- Admins can manage all document intake records
CREATE POLICY "Admins can manage document_intake"
ON public.document_intake
FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Operators and reviewers can read document intake records
CREATE POLICY "Operators can read document_intake"
ON public.document_intake
FOR SELECT
TO authenticated
USING (
    has_role(auth.uid(), 'admin'::app_role) OR 
    has_role(auth.uid(), 'operator'::app_role) OR 
    has_role(auth.uid(), 'reviewer'::app_role)
);

-- Service role can manage document intake records
CREATE POLICY "Service can manage document_intake"
ON public.document_intake
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- ============================================================
-- OCR_JOBS POLICIES
-- ============================================================

-- Admins can manage all OCR jobs
CREATE POLICY "Admins can manage ocr_jobs"
ON public.ocr_jobs
FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Operators and reviewers can read OCR jobs
CREATE POLICY "Operators can read ocr_jobs"
ON public.ocr_jobs
FOR SELECT
TO authenticated
USING (
    has_role(auth.uid(), 'admin'::app_role) OR 
    has_role(auth.uid(), 'operator'::app_role) OR 
    has_role(auth.uid(), 'reviewer'::app_role)
);

-- Service role can manage OCR jobs
CREATE POLICY "Service can manage ocr_jobs"
ON public.ocr_jobs
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- ============================================================
-- PARSING_RESULTS POLICIES
-- ============================================================

-- Admins can manage all parsing results
CREATE POLICY "Admins can manage parsing_results"
ON public.parsing_results
FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Operators and reviewers can read parsing results
CREATE POLICY "Operators can read parsing_results"
ON public.parsing_results
FOR SELECT
TO authenticated
USING (
    has_role(auth.uid(), 'admin'::app_role) OR 
    has_role(auth.uid(), 'operator'::app_role) OR 
    has_role(auth.uid(), 'reviewer'::app_role)
);

-- Service role can manage parsing results
CREATE POLICY "Service can manage parsing_results"
ON public.parsing_results
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- ============================================================
-- URGENCY_EVALUATIONS POLICIES
-- ============================================================

-- Admins can manage all urgency evaluations
CREATE POLICY "Admins can manage urgency_evaluations"
ON public.urgency_evaluations
FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Operators and reviewers can read urgency evaluations
CREATE POLICY "Operators can read urgency_evaluations"
ON public.urgency_evaluations
FOR SELECT
TO authenticated
USING (
    has_role(auth.uid(), 'admin'::app_role) OR 
    has_role(auth.uid(), 'operator'::app_role) OR 
    has_role(auth.uid(), 'reviewer'::app_role)
);

-- Service role can manage urgency evaluations
CREATE POLICY "Service can manage urgency_evaluations"
ON public.urgency_evaluations
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- ============================================================
-- PATIENT_MESSAGES POLICIES
-- ============================================================

-- Admins can manage all patient messages
CREATE POLICY "Admins can manage patient_messages"
ON public.patient_messages
FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Operators and reviewers can read patient messages
CREATE POLICY "Operators can read patient_messages"
ON public.patient_messages
FOR SELECT
TO authenticated
USING (
    has_role(auth.uid(), 'admin'::app_role) OR 
    has_role(auth.uid(), 'operator'::app_role) OR 
    has_role(auth.uid(), 'reviewer'::app_role)
);

-- Service role can manage patient messages
CREATE POLICY "Service can manage patient_messages"
ON public.patient_messages
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- Fix function search path for trigger function
DROP FUNCTION IF EXISTS update_document_intake_updated_at() CASCADE;

CREATE OR REPLACE FUNCTION update_document_intake_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- Recreate trigger
CREATE TRIGGER trigger_update_document_intake_updated_at
    BEFORE UPDATE ON public.document_intake
    FOR EACH ROW
    EXECUTE FUNCTION update_document_intake_updated_at();