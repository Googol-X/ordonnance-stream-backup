-- RLS Policies pour les patients - Version avec DROP IF EXISTS

-- 1. Les patients peuvent voir uniquement leurs propres documents via document_access
DROP POLICY IF EXISTS "Patients can view own documents via document_access" ON public.ingestions;
CREATE POLICY "Patients can view own documents via document_access"
  ON public.ingestions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.document_access
      WHERE document_access.doc_id = ingestions.doc_id
      AND document_access.user_id = auth.uid()
    )
    AND has_role(auth.uid(), 'patient')
  );

DROP POLICY IF EXISTS "Patients can view own parsed_tests" ON public.parsed_tests;
CREATE POLICY "Patients can view own parsed_tests"
  ON public.parsed_tests FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.document_access
      WHERE document_access.doc_id = parsed_tests.doc_id
      AND document_access.user_id = auth.uid()
    )
    AND has_role(auth.uid(), 'patient')
  );

DROP POLICY IF EXISTS "Patients can view own rules_outputs" ON public.rules_outputs;
CREATE POLICY "Patients can view own rules_outputs"
  ON public.rules_outputs FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.document_access
      WHERE document_access.doc_id = rules_outputs.doc_id
      AND document_access.user_id = auth.uid()
    )
    AND has_role(auth.uid(), 'patient')
  );

DROP POLICY IF EXISTS "Patients can view own dossiers" ON public.dossiers_patient;
CREATE POLICY "Patients can view own dossiers"
  ON public.dossiers_patient FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.document_access
      WHERE document_access.doc_id = dossiers_patient.doc_id
      AND document_access.user_id = auth.uid()
    )
    AND has_role(auth.uid(), 'patient')
  );

-- 2. Les patients peuvent lire leur propre profil uniquement
DROP POLICY IF EXISTS "Patients can read own profile" ON public.profiles;
CREATE POLICY "Patients can read own profile"
  ON public.profiles FOR SELECT
  USING (id = auth.uid() AND has_role(auth.uid(), 'patient'));

DROP POLICY IF EXISTS "Patients can update own profile" ON public.profiles;
CREATE POLICY "Patients can update own profile"
  ON public.profiles FOR UPDATE
  USING (id = auth.uid() AND has_role(auth.uid(), 'patient'))
  WITH CHECK (id = auth.uid() AND has_role(auth.uid(), 'patient'));

-- 3. Bloquer l'accès des patients aux tables admin
DROP POLICY IF EXISTS "Patients cannot access audit_logs" ON public.audit_logs;
CREATE POLICY "Patients cannot access audit_logs"
  ON public.audit_logs FOR ALL
  USING (NOT has_role(auth.uid(), 'patient'));

DROP POLICY IF EXISTS "Patients cannot access incidents" ON public.incidents;
CREATE POLICY "Patients cannot access incidents"
  ON public.incidents FOR ALL
  USING (NOT has_role(auth.uid(), 'patient'));

DROP POLICY IF EXISTS "Patients cannot access system_alerts" ON public.system_alerts;
CREATE POLICY "Patients cannot access system_alerts"
  ON public.system_alerts FOR ALL
  USING (NOT has_role(auth.uid(), 'patient'));

DROP POLICY IF EXISTS "Patients cannot access circuit_breaker_state" ON public.circuit_breaker_state;
CREATE POLICY "Patients cannot access circuit_breaker_state"
  ON public.circuit_breaker_state FOR ALL
  USING (NOT has_role(auth.uid(), 'patient'));

DROP POLICY IF EXISTS "Patients cannot access monitoring_snapshots" ON public.monitoring_snapshots;
CREATE POLICY "Patients cannot access monitoring_snapshots"
  ON public.monitoring_snapshots FOR ALL
  USING (NOT has_role(auth.uid(), 'patient'));

DROP POLICY IF EXISTS "Patients cannot access preprod_reports" ON public.preprod_reports;
CREATE POLICY "Patients cannot access preprod_reports"
  ON public.preprod_reports FOR ALL
  USING (NOT has_role(auth.uid(), 'patient'));

DROP POLICY IF EXISTS "Patients cannot access pilot tables" ON public.pilot_shadow_runs;
CREATE POLICY "Patients cannot access pilot tables"
  ON public.pilot_shadow_runs FOR ALL
  USING (NOT has_role(auth.uid(), 'patient'));

DROP POLICY IF EXISTS "Patients cannot access audit_reports" ON public.audit_reports;
CREATE POLICY "Patients cannot access audit_reports"
  ON public.audit_reports FOR ALL
  USING (NOT has_role(auth.uid(), 'patient'));

DROP POLICY IF EXISTS "Patients cannot access hds tables" ON public.hds_monitoring_reports;
CREATE POLICY "Patients cannot access hds tables"
  ON public.hds_monitoring_reports FOR ALL
  USING (NOT has_role(auth.uid(), 'patient'));

-- 4. Les patients peuvent voir leurs propres enregistrements patients
DROP POLICY IF EXISTS "Patients can read own patient record" ON public.patients;
CREATE POLICY "Patients can read own patient record"
  ON public.patients FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
      AND profiles.email = patients.email
    )
    AND has_role(auth.uid(), 'patient')
  );

DROP POLICY IF EXISTS "Patients can update own patient record" ON public.patients;
CREATE POLICY "Patients can update own patient record"
  ON public.patients FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
      AND profiles.email = patients.email
    )
    AND has_role(auth.uid(), 'patient')
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
      AND profiles.email = patients.email
    )
    AND has_role(auth.uid(), 'patient')
  );

-- 5. Les patients peuvent voir leur propre document_access
DROP POLICY IF EXISTS "Patients can view own document_access" ON public.document_access;
CREATE POLICY "Patients can view own document_access"
  ON public.document_access FOR SELECT
  USING (user_id = auth.uid() AND has_role(auth.uid(), 'patient'));