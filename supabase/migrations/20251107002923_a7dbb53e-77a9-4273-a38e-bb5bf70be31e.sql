-- Table pour stocker les rapports d'import de dictionnaires
CREATE TABLE IF NOT EXISTS public.dict_import_reports (
  report_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version TEXT NOT NULL,
  report_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Index pour recherche par version et date
CREATE INDEX IF NOT EXISTS idx_dict_import_reports_version ON public.dict_import_reports(version);
CREATE INDEX IF NOT EXISTS idx_dict_import_reports_created_at ON public.dict_import_reports(created_at_utc DESC);

-- RLS: Admin peut gérer, tous peuvent lire
ALTER TABLE public.dict_import_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin can manage dict_import_reports"
  ON public.dict_import_reports
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Public can read dict_import_reports"
  ON public.dict_import_reports
  FOR SELECT
  USING (true);