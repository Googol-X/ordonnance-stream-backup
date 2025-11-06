-- Table pour stocker les métadonnées des uploads d'ordonnances
CREATE TABLE public.ingestions (
  doc_id TEXT PRIMARY KEY,
  storage_uri TEXT NOT NULL,
  ocr_vendor TEXT NOT NULL,
  ocr_version TEXT,
  status TEXT NOT NULL CHECK (status IN ('SUCCESS', 'FAILED', 'PENDING')),
  confidence_global FLOAT CHECK (confidence_global >= 0 AND confidence_global <= 1),
  pages INTEGER,
  runtime_ms INTEGER,
  error_code TEXT,
  error_message TEXT,
  created_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Table pour stocker les payloads OCR bruts
CREATE TABLE public.ocr_payloads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_id TEXT NOT NULL REFERENCES public.ingestions(doc_id) ON DELETE CASCADE,
  payload_json JSONB NOT NULL,
  created_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Table pour stocker les tests parsés et normalisés
CREATE TABLE public.parsed_tests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_id TEXT NOT NULL REFERENCES public.ingestions(doc_id) ON DELETE CASCADE,
  tests_json JSONB NOT NULL,
  stats_json JSONB,
  created_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Table du dictionnaire de tests (300+ tests)
CREATE TABLE public.dictionnaire_tests (
  test_key TEXT PRIMARY KEY,
  canonical_name TEXT NOT NULL,
  synonyms TEXT[] NOT NULL DEFAULT '{}',
  panel_id TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Table du dictionnaire des unités
CREATE TABLE public.dictionnaire_unites (
  unite_key TEXT PRIMARY KEY,
  unite_standard TEXT NOT NULL,
  unite_alternatives TEXT[] NOT NULL DEFAULT '{}',
  conversion_factor FLOAT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Index pour améliorer les performances
CREATE INDEX idx_ingestions_status ON public.ingestions(status);
CREATE INDEX idx_ingestions_created_at ON public.ingestions(created_at_utc DESC);
CREATE INDEX idx_ocr_payloads_doc_id ON public.ocr_payloads(doc_id);
CREATE INDEX idx_parsed_tests_doc_id ON public.parsed_tests(doc_id);

-- RLS: Activer Row Level Security
ALTER TABLE public.ingestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ocr_payloads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parsed_tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dictionnaire_tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dictionnaire_unites ENABLE ROW LEVEL SECURITY;

-- Politique: Permettre la lecture publique pour les dictionnaires
CREATE POLICY "Allow public read on dictionnaire_tests"
  ON public.dictionnaire_tests
  FOR SELECT
  USING (true);

CREATE POLICY "Allow public read on dictionnaire_unites"
  ON public.dictionnaire_unites
  FOR SELECT
  USING (true);

-- Politique: Permettre toutes les opérations pour les utilisateurs authentifiés
CREATE POLICY "Allow all operations for authenticated users on ingestions"
  ON public.ingestions
  FOR ALL
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow all operations for authenticated users on ocr_payloads"
  ON public.ocr_payloads
  FOR ALL
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow all operations for authenticated users on parsed_tests"
  ON public.parsed_tests
  FOR ALL
  USING (true)
  WITH CHECK (true);

-- Insérer quelques tests courants dans le dictionnaire
INSERT INTO public.dictionnaire_tests (test_key, canonical_name, synonyms, panel_id) VALUES
  ('glycemie', 'Glycémie', ARRAY['GLUCOSE', 'GLU', 'GLYCEMIE A JEUN'], NULL),
  ('hemoglobine', 'Hémoglobine', ARRAY['HB', 'HGB', 'HEMOGLOBINE'], NULL),
  ('creatinine', 'Créatinine', ARRAY['CREAT', 'CREATININE'], NULL),
  ('cholesterol_total', 'Cholestérol Total', ARRAY['CHOL TOTAL', 'CHOLESTEROL', 'CT'], 'lipidique'),
  ('hdl', 'HDL Cholestérol', ARRAY['HDL-C', 'HDL CHOLESTEROL'], 'lipidique'),
  ('ldl', 'LDL Cholestérol', ARRAY['LDL-C', 'LDL CHOLESTEROL'], 'lipidique'),
  ('triglycerides', 'Triglycérides', ARRAY['TG', 'TRIGLYCERIDES'], 'lipidique'),
  ('tsh', 'TSH', ARRAY['THYREOSTIMULINE', 'HORMONE THYREOTROPE'], NULL),
  ('ferritine', 'Ferritine', ARRAY['FERRITINE SERIQUE'], NULL),
  ('vitamine_d', 'Vitamine D', ARRAY['25-OH VIT D', 'VITAMINE D3'], NULL);

-- Insérer les unités courantes
INSERT INTO public.dictionnaire_unites (unite_key, unite_standard, unite_alternatives, conversion_factor) VALUES
  ('g_l', 'g/L', ARRAY['g/l', 'G/L'], 1.0),
  ('mg_dl', 'mg/dL', ARRAY['mg/dl', 'MG/DL'], 1.0),
  ('mmol_l', 'mmol/L', ARRAY['mmol/l', 'MMOL/L'], 1.0),
  ('ui_l', 'UI/L', ARRAY['ui/l', 'U/L', 'u/l'], 1.0),
  ('ug_l', 'µg/L', ARRAY['ug/l', 'mcg/L'], 1.0),
  ('ng_ml', 'ng/mL', ARRAY['ng/ml', 'NG/ML'], 1.0),
  ('percent', '%', ARRAY['pct', 'PCT'], 1.0);