-- ============================================================================
-- RLS Policies pour Tests E2E en PREPROD
-- ============================================================================
-- Objectif: Autoriser les opérations de test sans ouvrir la production
-- Garde-fous: ENVIRONMENT='PREPROD' + préfixe TEST- obligatoire
-- ============================================================================

-- ============================================================================
-- 1. STORAGE: Bucket ordonnances - Upload et lecture de fichiers de test
-- ============================================================================

-- Politique pour upload de fichiers de test
CREATE POLICY "allow_test_uploads_preprod"
ON storage.objects
FOR INSERT
TO anon, authenticated
WITH CHECK (
  bucket_id = 'ordonnances'
  AND (storage.foldername(name))[1] LIKE 'TEST-%'
  AND EXISTS (
    SELECT 1 FROM public.system_config 
    WHERE config_key = 'ENVIRONMENT' 
    AND config_value = 'PREPROD'
  )
);

-- Politique pour lecture de fichiers de test
CREATE POLICY "allow_test_reads_preprod"
ON storage.objects
FOR SELECT
TO anon, authenticated
USING (
  bucket_id = 'ordonnances'
  AND (storage.foldername(name))[1] LIKE 'TEST-%'
  AND EXISTS (
    SELECT 1 FROM public.system_config 
    WHERE config_key = 'ENVIRONMENT' 
    AND config_value = 'PREPROD'
  )
);

-- ============================================================================
-- 2. VALIDATION_LOGS: Permettre les inserts système en PREPROD
-- ============================================================================

CREATE POLICY "allow_system_validation_inserts_preprod"
ON public.validation_logs
FOR INSERT
TO anon, authenticated
WITH CHECK (
  validation_type IN ('pipeline_upload_e2e', 'dictionary_validation', 'e2e_tests')
  AND EXISTS (
    SELECT 1 FROM public.system_config 
    WHERE config_key = 'ENVIRONMENT' 
    AND config_value = 'PREPROD'
  )
);

-- ============================================================================
-- 3. INGESTIONS: Permettre les inserts de test en PREPROD
-- ============================================================================

CREATE POLICY "allow_test_ingestions_preprod"
ON public.ingestions
FOR INSERT
TO anon
WITH CHECK (
  doc_id LIKE 'TEST-%'
  AND EXISTS (
    SELECT 1 FROM public.system_config 
    WHERE config_key = 'ENVIRONMENT' 
    AND config_value = 'PREPROD'
  )
);

-- Permettre lecture des ingestions de test
CREATE POLICY "allow_test_ingestions_read_preprod"
ON public.ingestions
FOR SELECT
TO anon
USING (
  doc_id LIKE 'TEST-%'
  AND EXISTS (
    SELECT 1 FROM public.system_config 
    WHERE config_key = 'ENVIRONMENT' 
    AND config_value = 'PREPROD'
  )
);

-- ============================================================================
-- 4. INTAKE_SOURCES: Permettre les inserts de sources de test
-- ============================================================================

CREATE POLICY "allow_test_intake_sources_preprod"
ON public.intake_sources
FOR INSERT
TO anon
WITH CHECK (
  doc_id LIKE 'TEST-%'
  AND EXISTS (
    SELECT 1 FROM public.system_config 
    WHERE config_key = 'ENVIRONMENT' 
    AND config_value = 'PREPROD'
  )
);

-- ============================================================================
-- 5. REALTIME_INGESTIONS: Permettre lecture de test
-- ============================================================================

CREATE POLICY "allow_test_realtime_reads_preprod"
ON public.realtime_ingestions
FOR SELECT
TO anon
USING (
  doc_id LIKE 'TEST-%'
  AND EXISTS (
    SELECT 1 FROM public.system_config 
    WHERE config_key = 'ENVIRONMENT' 
    AND config_value = 'PREPROD'
  )
);

-- ============================================================================
-- 6. PIPELINE_EVENTS: Permettre lecture de test pour monitoring
-- ============================================================================

CREATE POLICY "allow_test_pipeline_reads_preprod"
ON public.pipeline_events
FOR SELECT
TO anon
USING (
  doc_id LIKE 'TEST-%'
  AND EXISTS (
    SELECT 1 FROM public.system_config 
    WHERE config_key = 'ENVIRONMENT' 
    AND config_value = 'PREPROD'
  )
);

-- ============================================================================
-- 7. OCR_PAYLOADS, PARSED_TESTS, RULES_OUTPUTS: Lecture de test
-- ============================================================================

CREATE POLICY "allow_test_ocr_reads_preprod"
ON public.ocr_payloads
FOR SELECT
TO anon
USING (
  doc_id LIKE 'TEST-%'
  AND EXISTS (
    SELECT 1 FROM public.system_config 
    WHERE config_key = 'ENVIRONMENT' 
    AND config_value = 'PREPROD'
  )
);

CREATE POLICY "allow_test_parsed_reads_preprod"
ON public.parsed_tests
FOR SELECT
TO anon
USING (
  doc_id LIKE 'TEST-%'
  AND EXISTS (
    SELECT 1 FROM public.system_config 
    WHERE config_key = 'ENVIRONMENT' 
    AND config_value = 'PREPROD'
  )
);

CREATE POLICY "allow_test_rules_reads_preprod"
ON public.rules_outputs
FOR SELECT
TO anon
USING (
  doc_id LIKE 'TEST-%'
  AND EXISTS (
    SELECT 1 FROM public.system_config 
    WHERE config_key = 'ENVIRONMENT' 
    AND config_value = 'PREPROD'
  )
);

CREATE POLICY "allow_test_dossiers_reads_preprod"
ON public.dossiers_patient
FOR SELECT
TO anon
USING (
  doc_id LIKE 'TEST-%'
  AND EXISTS (
    SELECT 1 FROM public.system_config 
    WHERE config_key = 'ENVIRONMENT' 
    AND config_value = 'PREPROD'
  )
);

-- ============================================================================
-- COMMENTAIRE FINAL
-- ============================================================================
-- Ces politiques permettent les tests E2E en PREPROD uniquement
-- Garde-fous:
--   - Condition PREPROD obligatoire (vérification system_config)
--   - Préfixe TEST- obligatoire sur tous les doc_id
--   - Pas d'accès aux données patients réelles
--   - Désactivation automatique en PRODUCTION