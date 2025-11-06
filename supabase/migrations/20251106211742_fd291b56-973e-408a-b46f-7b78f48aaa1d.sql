-- ============================================================
-- MODULE RGPD: Rétention, Anonymisation, Registre & Audit v1
-- ============================================================

-- 1) Ajouter retention_state aux tables concernées
CREATE TYPE retention_state AS ENUM ('LIVE', 'PURGED', 'ANONYMIZED');

ALTER TABLE public.ingestions 
ADD COLUMN retention_state retention_state DEFAULT 'LIVE',
ADD COLUMN purged_at_utc TIMESTAMP WITH TIME ZONE;

ALTER TABLE public.ocr_payloads 
ADD COLUMN retention_state retention_state DEFAULT 'LIVE',
ADD COLUMN purged_at_utc TIMESTAMP WITH TIME ZONE;

ALTER TABLE public.parsed_tests 
ADD COLUMN retention_state retention_state DEFAULT 'LIVE',
ADD COLUMN purged_at_utc TIMESTAMP WITH TIME ZONE;

ALTER TABLE public.rules_outputs 
ADD COLUMN retention_state retention_state DEFAULT 'LIVE',
ADD COLUMN purged_at_utc TIMESTAMP WITH TIME ZONE;

ALTER TABLE public.dossiers_patient 
ADD COLUMN retention_state retention_state DEFAULT 'LIVE',
ADD COLUMN purged_at_utc TIMESTAMP WITH TIME ZONE;

-- 2) Ajouter historique consentement à patients
ALTER TABLE public.patients 
ADD COLUMN consentement_notification_history JSONB DEFAULT '[]'::jsonb;

-- 3) Créer table registre_rgpd
CREATE TABLE public.registre_rgpd (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  traitement TEXT NOT NULL,
  base_legale TEXT NOT NULL,
  finalite TEXT NOT NULL,
  donnees_traitees JSONB NOT NULL DEFAULT '[]'::jsonb,
  duree_conservation INTEGER NOT NULL,
  sous_traitants JSONB NOT NULL DEFAULT '[]'::jsonb,
  mesures_techniques JSONB NOT NULL DEFAULT '[]'::jsonb,
  dernier_update_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  created_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.registre_rgpd ENABLE ROW LEVEL SECURITY;

-- 4) Créer table gdpr_reports
CREATE TABLE public.gdpr_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL CHECK (status IN ('OK', 'WARNINGS', 'ERRORS')),
  issues JSONB NOT NULL DEFAULT '[]'::jsonb,
  stats JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.gdpr_reports ENABLE ROW LEVEL SECURITY;

-- 5) RLS Policies strictes pour rôles RGPD

-- Policies pour ocr_payloads (accès très restreint)
DROP POLICY IF EXISTS "Allow all operations for authenticated users on ocr_payloads" ON public.ocr_payloads;

CREATE POLICY "Admin RGPD can access ocr_payloads"
ON public.ocr_payloads
FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role));

-- Policies pour dossiers_patient (accès restreint)
DROP POLICY IF EXISTS "Allow all operations for authenticated users on dossiers_patien" ON public.dossiers_patient;
DROP POLICY IF EXISTS "Allow public read on dossiers_patient" ON public.dossiers_patient;

CREATE POLICY "Admin and reviewers can read dossiers_patient"
ON public.dossiers_patient
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role) OR
  public.has_role(auth.uid(), 'reviewer'::app_role) OR
  public.has_role(auth.uid(), 'operator'::app_role)
);

CREATE POLICY "Admin can manage dossiers_patient"
ON public.dossiers_patient
FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

-- Policies pour notifications_log (accès restreint)
DROP POLICY IF EXISTS "Allow all operations for authenticated users on notifications_l" ON public.notifications_log;
DROP POLICY IF EXISTS "Allow public read on notifications_log" ON public.notifications_log;

CREATE POLICY "Admin RGPD can access notifications_log"
ON public.notifications_log
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "System can insert notifications_log"
ON public.notifications_log
FOR INSERT
TO authenticated
WITH CHECK (true);

-- Policies pour registre_rgpd
CREATE POLICY "Admin RGPD can manage registre"
ON public.registre_rgpd
FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Reviewers can read registre"
ON public.registre_rgpd
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role) OR
  public.has_role(auth.uid(), 'reviewer'::app_role)
);

-- Policies pour gdpr_reports
CREATE POLICY "Admin RGPD can manage reports"
ON public.gdpr_reports
FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Reviewers can read reports"
ON public.gdpr_reports
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role) OR
  public.has_role(auth.uid(), 'reviewer'::app_role)
);

-- 6) Index pour performance
CREATE INDEX idx_ingestions_retention ON public.ingestions(retention_state, created_at_utc);
CREATE INDEX idx_ocr_payloads_retention ON public.ocr_payloads(retention_state, created_at_utc);
CREATE INDEX idx_parsed_tests_retention ON public.parsed_tests(retention_state, created_at_utc);
CREATE INDEX idx_dossiers_retention ON public.dossiers_patient(retention_state, created_at_utc);
CREATE INDEX idx_gdpr_reports_date ON public.gdpr_reports(report_date DESC);