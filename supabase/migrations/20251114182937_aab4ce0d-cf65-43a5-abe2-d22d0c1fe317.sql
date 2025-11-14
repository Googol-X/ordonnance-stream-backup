-- Create rgpd_audit table for tracking anonymization/purge operations
CREATE TABLE IF NOT EXISTS public.rgpd_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operation_type TEXT NOT NULL CHECK (operation_type IN ('anonymize', 'purge_7d', 'purge_30d')),
  intake_id UUID,
  doc_id TEXT,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  executed_by UUID,
  records_affected INTEGER NOT NULL DEFAULT 0,
  tables_affected TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.rgpd_audit ENABLE ROW LEVEL SECURITY;

-- RLS Policies for rgpd_audit
CREATE POLICY "Admins can read rgpd_audit"
  ON public.rgpd_audit
  FOR SELECT
  USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Service can manage rgpd_audit"
  ON public.rgpd_audit
  FOR ALL
  USING (true)
  WITH CHECK (true);

-- Create indexes
CREATE INDEX idx_rgpd_audit_operation ON public.rgpd_audit(operation_type);
CREATE INDEX idx_rgpd_audit_intake ON public.rgpd_audit(intake_id);
CREATE INDEX idx_rgpd_audit_executed_at ON public.rgpd_audit(executed_at);

-- Create anonymize_pii function
CREATE OR REPLACE FUNCTION public.anonymize_pii(_intake_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  affected_count INTEGER := 0;
  row_count_temp INTEGER;
  tables_list TEXT[] := '{}';
  result JSONB;
BEGIN
  -- SECURITY: Only admin or service role
  IF auth.uid() IS NOT NULL THEN
    IF NOT has_role(auth.uid(), 'admin') THEN
      RAISE EXCEPTION 'Unauthorized: admin role required for anonymization';
    END IF;
  END IF;

  -- Anonymize patient_messages
  UPDATE public.patient_messages
  SET 
    message_content = 'ANONYMIZED',
    categorized_instructions = '{}'::jsonb,
    delivery_status = 'ANONYMIZED'
  WHERE intake_id = _intake_id;
  
  GET DIAGNOSTICS row_count_temp = ROW_COUNT;
  affected_count := affected_count + row_count_temp;
  IF row_count_temp > 0 THEN
    tables_list := array_append(tables_list, 'patient_messages');
  END IF;

  -- Anonymize parsing_results
  UPDATE public.parsing_results
  SET 
    tests_extracted = '[]'::jsonb,
    stats = jsonb_build_object('anonymized', true, 'anonymized_at', NOW()),
    error_message = NULL
  WHERE intake_id = _intake_id;
  
  GET DIAGNOSTICS row_count_temp = ROW_COUNT;
  affected_count := affected_count + row_count_temp;
  IF row_count_temp > 0 THEN
    tables_list := array_append(tables_list, 'parsing_results');
  END IF;

  -- Anonymize document_intake source_metadata
  UPDATE public.document_intake
  SET 
    source_metadata = jsonb_build_object('anonymized', true, 'anonymized_at', NOW()),
    original_filename = 'anonymized.pdf',
    error_details = NULL
  WHERE id = _intake_id;
  
  GET DIAGNOSTICS row_count_temp = ROW_COUNT;
  affected_count := affected_count + row_count_temp;
  IF row_count_temp > 0 THEN
    tables_list := array_append(tables_list, 'document_intake');
  END IF;

  -- Log the anonymization
  INSERT INTO public.rgpd_audit (
    operation_type,
    intake_id,
    executed_by,
    records_affected,
    tables_affected,
    reason,
    metadata
  ) VALUES (
    'anonymize',
    _intake_id,
    auth.uid(),
    affected_count,
    tables_list,
    'Manual or scheduled anonymization',
    jsonb_build_object(
      'timestamp', NOW(),
      'affected_records', affected_count
    )
  );

  result := jsonb_build_object(
    'success', true,
    'intake_id', _intake_id,
    'records_affected', affected_count,
    'tables_affected', tables_list
  );

  RETURN result;
END;
$$;

-- Create purge_old_data_7d function for daily purge
CREATE OR REPLACE FUNCTION public.purge_old_data_7d()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  total_affected INTEGER := 0;
  row_count_temp INTEGER;
  tables_list TEXT[] := '{}';
  cutoff_date TIMESTAMPTZ;
BEGIN
  cutoff_date := NOW() - INTERVAL '7 days';

  -- Delete old patient_messages
  DELETE FROM public.patient_messages
  WHERE created_at < cutoff_date
    AND delivery_status IN ('DELIVERED', 'FAILED');
  
  GET DIAGNOSTICS row_count_temp = ROW_COUNT;
  total_affected := total_affected + row_count_temp;
  IF row_count_temp > 0 THEN
    tables_list := array_append(tables_list, 'patient_messages');
  END IF;

  -- Delete old ocr_jobs
  DELETE FROM public.ocr_jobs
  WHERE created_at < cutoff_date
    AND status IN ('COMPLETED', 'FAILED');
  
  GET DIAGNOSTICS row_count_temp = ROW_COUNT;
  total_affected := total_affected + row_count_temp;
  IF row_count_temp > 0 THEN
    tables_list := array_append(tables_list, 'ocr_jobs');
  END IF;

  -- Log the purge
  INSERT INTO public.rgpd_audit (
    operation_type,
    executed_at,
    records_affected,
    tables_affected,
    reason,
    metadata
  ) VALUES (
    'purge_7d',
    NOW(),
    total_affected,
    tables_list,
    'Automated 7-day purge',
    jsonb_build_object(
      'cutoff_date', cutoff_date,
      'records_purged', total_affected
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'records_purged', total_affected,
    'tables_affected', tables_list,
    'cutoff_date', cutoff_date
  );
END;
$$;

-- Create purge_old_data_30d function for weekly purge
CREATE OR REPLACE FUNCTION public.purge_old_data_30d()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  total_affected INTEGER := 0;
  row_count_temp INTEGER;
  tables_list TEXT[] := '{}';
  cutoff_date TIMESTAMPTZ;
BEGIN
  cutoff_date := NOW() - INTERVAL '30 days';

  -- Delete old parsing_results
  DELETE FROM public.parsing_results
  WHERE created_at < cutoff_date
    AND status IN ('COMPLETED', 'FAILED');
  
  GET DIAGNOSTICS row_count_temp = ROW_COUNT;
  total_affected := total_affected + row_count_temp;
  IF row_count_temp > 0 THEN
    tables_list := array_append(tables_list, 'parsing_results');
  END IF;

  -- Delete old urgency_evaluations
  DELETE FROM public.urgency_evaluations
  WHERE created_at < cutoff_date;
  
  GET DIAGNOSTICS row_count_temp = ROW_COUNT;
  total_affected := total_affected + row_count_temp;
  IF row_count_temp > 0 THEN
    tables_list := array_append(tables_list, 'urgency_evaluations');
  END IF;

  -- Delete old document_intake records
  DELETE FROM public.document_intake
  WHERE created_at < cutoff_date
    AND status IN ('COMPLETED', 'FAILED');
  
  GET DIAGNOSTICS row_count_temp = ROW_COUNT;
  total_affected := total_affected + row_count_temp;
  IF row_count_temp > 0 THEN
    tables_list := array_append(tables_list, 'document_intake');
  END IF;

  -- Log the purge
  INSERT INTO public.rgpd_audit (
    operation_type,
    executed_at,
    records_affected,
    tables_affected,
    reason,
    metadata
  ) VALUES (
    'purge_30d',
    NOW(),
    total_affected,
    tables_list,
    'Automated 30-day purge',
    jsonb_build_object(
      'cutoff_date', cutoff_date,
      'records_purged', total_affected
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'records_purged', total_affected,
    'tables_affected', tables_list,
    'cutoff_date', cutoff_date
  );
END;
$$;

COMMENT ON TABLE public.rgpd_audit IS 'Audit trail for RGPD anonymization and purge operations';
COMMENT ON FUNCTION public.anonymize_pii IS 'Anonymize PII data for a specific intake';
COMMENT ON FUNCTION public.purge_old_data_7d IS 'Daily purge of data older than 7 days';
COMMENT ON FUNCTION public.purge_old_data_30d IS 'Weekly purge of data older than 30 days';