-- ============================================
-- SÉCURISATION DES TABLES MÉDICALES
-- Révocation PUBLIC + Policies par rôles
-- ============================================

-- 1. INGESTIONS: Supprimer les policies trop permissives
DROP POLICY IF EXISTS "Allow all operations for authenticated users on ingestions" ON public.ingestions;
DROP POLICY IF EXISTS "Allow public read on ingestions" ON public.ingestions;

-- Policies restrictives pour ingestions
CREATE POLICY "Admin can manage ingestions"
ON public.ingestions
FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Reviewers can read ingestions"
ON public.ingestions
FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'admin'::app_role) OR 
  has_role(auth.uid(), 'reviewer'::app_role) OR 
  has_role(auth.uid(), 'operator'::app_role)
);

CREATE POLICY "Service role can insert ingestions"
ON public.ingestions
FOR INSERT
TO service_role
WITH CHECK (true);

CREATE POLICY "Service role can update ingestions"
ON public.ingestions
FOR UPDATE
TO service_role
USING (true);

-- 2. PIPELINE_EVENTS: Supprimer les policies trop permissives
DROP POLICY IF EXISTS "Allow all operations for authenticated users on pipeline_events" ON public.pipeline_events;
DROP POLICY IF EXISTS "Allow public read on pipeline_events" ON public.pipeline_events;

-- Policies restrictives pour pipeline_events
CREATE POLICY "Admin can manage pipeline_events"
ON public.pipeline_events
FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Reviewers can read pipeline_events"
ON public.pipeline_events
FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'admin'::app_role) OR 
  has_role(auth.uid(), 'reviewer'::app_role) OR 
  has_role(auth.uid(), 'operator'::app_role)
);

CREATE POLICY "Service role can insert pipeline_events"
ON public.pipeline_events
FOR INSERT
TO service_role
WITH CHECK (true);

-- 3. PARSED_TESTS: Supprimer les policies trop permissives
DROP POLICY IF EXISTS "Allow all operations for authenticated users on parsed_tests" ON public.parsed_tests;

-- Policies restrictives pour parsed_tests
CREATE POLICY "Admin can manage parsed_tests"
ON public.parsed_tests
FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Reviewers can read parsed_tests"
ON public.parsed_tests
FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'admin'::app_role) OR 
  has_role(auth.uid(), 'reviewer'::app_role) OR 
  has_role(auth.uid(), 'operator'::app_role)
);

CREATE POLICY "Service role can insert parsed_tests"
ON public.parsed_tests
FOR INSERT
TO service_role
WITH CHECK (true);

-- 4. DOSSIERS_PATIENT: Garder les policies existantes (déjà correctes)
-- Pas de changement nécessaire

-- 5. NOTIFICATIONS_LOG: Garder les policies existantes (déjà correctes)
-- Pas de changement nécessaire

-- ============================================
-- SÉCURISATION STORAGE (bucket ordonnances)
-- ============================================

-- Mettre le bucket ordonnances en privé (déjà le cas, mais on force)
UPDATE storage.buckets 
SET public = false 
WHERE id = 'ordonnances';

-- Supprimer les anciennes policies storage si elles existent
DROP POLICY IF EXISTS "Public can read ordonnances" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated can upload ordonnances" ON storage.objects;

-- Policy: Seuls admin/reviewer/operator peuvent lire (via signed URLs)
CREATE POLICY "Authorized users can read ordonnances"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'ordonnances' AND
  (
    has_role(auth.uid(), 'admin'::app_role) OR 
    has_role(auth.uid(), 'reviewer'::app_role) OR 
    has_role(auth.uid(), 'operator'::app_role)
  )
);

-- Policy: Service role peut upload (edge functions)
CREATE POLICY "Service role can upload ordonnances"
ON storage.objects
FOR INSERT
TO service_role
WITH CHECK (bucket_id = 'ordonnances');

-- Policy: Service role peut update
CREATE POLICY "Service role can update ordonnances"
ON storage.objects
FOR UPDATE
TO service_role
USING (bucket_id = 'ordonnances');

-- Policy: Admin peut delete
CREATE POLICY "Admin can delete ordonnances"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'ordonnances' AND
  has_role(auth.uid(), 'admin'::app_role)
);

-- ============================================
-- MONITORING SNAPSHOTS: Restreindre aussi
-- ============================================

DROP POLICY IF EXISTS "Allow all operations for authenticated users on monitoring_snap" ON public.monitoring_snapshots;
DROP POLICY IF EXISTS "Allow public read on monitoring_snapshots" ON public.monitoring_snapshots;

CREATE POLICY "Admin can manage monitoring_snapshots"
ON public.monitoring_snapshots
FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Reviewers can read monitoring_snapshots"
ON public.monitoring_snapshots
FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'admin'::app_role) OR 
  has_role(auth.uid(), 'reviewer'::app_role) OR 
  has_role(auth.uid(), 'operator'::app_role)
);

CREATE POLICY "Service role can insert monitoring_snapshots"
ON public.monitoring_snapshots
FOR INSERT
TO service_role
WITH CHECK (true);

-- ============================================
-- OCR_PAYLOADS: Restreindre l'accès PUBLIC
-- ============================================

DROP POLICY IF EXISTS "Allow public inserts on ocr_payloads for testing" ON public.ocr_payloads;
DROP POLICY IF EXISTS "Allow public select on ocr_payloads for testing" ON public.ocr_payloads;

CREATE POLICY "Reviewers can read ocr_payloads"
ON public.ocr_payloads
FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'admin'::app_role) OR 
  has_role(auth.uid(), 'reviewer'::app_role) OR 
  has_role(auth.uid(), 'operator'::app_role)
);

CREATE POLICY "Service role can insert ocr_payloads"
ON public.ocr_payloads
FOR INSERT
TO service_role
WITH CHECK (true);

-- ============================================
-- REVIEW TABLES: Restreindre aussi
-- ============================================

DROP POLICY IF EXISTS "Allow all operations for authenticated users on review_audit" ON public.review_audit;
DROP POLICY IF EXISTS "Allow public read on review_audit" ON public.review_audit;

CREATE POLICY "Reviewers can read review_audit"
ON public.review_audit
FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'admin'::app_role) OR 
  has_role(auth.uid(), 'reviewer'::app_role)
);

CREATE POLICY "Service role can insert review_audit"
ON public.review_audit
FOR INSERT
TO service_role
WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all operations for authenticated users on review_drafts" ON public.review_drafts;

CREATE POLICY "Reviewers can manage review_drafts"
ON public.review_drafts
FOR ALL
TO authenticated
USING (
  has_role(auth.uid(), 'admin'::app_role) OR 
  has_role(auth.uid(), 'reviewer'::app_role)
)
WITH CHECK (
  has_role(auth.uid(), 'admin'::app_role) OR 
  has_role(auth.uid(), 'reviewer'::app_role)
);

-- ============================================
-- PATIENTS TABLE: Supprimer accès trop large
-- ============================================

DROP POLICY IF EXISTS "Patients can update their own data" ON public.patients;
DROP POLICY IF EXISTS "Patients can view their own data" ON public.patients;

CREATE POLICY "Admin can manage patients"
ON public.patients
FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Reviewers can read patients"
ON public.patients
FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'admin'::app_role) OR 
  has_role(auth.uid(), 'reviewer'::app_role)
);

CREATE POLICY "Service role can manage patients"
ON public.patients
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);