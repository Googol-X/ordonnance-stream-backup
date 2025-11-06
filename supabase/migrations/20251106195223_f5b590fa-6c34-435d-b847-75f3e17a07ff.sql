-- Table pour stocker les sorties du moteur de règles
CREATE TABLE public.rules_outputs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_id TEXT NOT NULL REFERENCES public.ingestions(doc_id) ON DELETE CASCADE,
  urgence_json JSONB NOT NULL,
  consignes_json JSONB NOT NULL,
  message_patient TEXT NOT NULL,
  flags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Table du dictionnaire des consignes pré-analytiques
CREATE TABLE public.dictionnaire_preanalytiques (
  test_key TEXT PRIMARY KEY,
  consignes TEXT[] NOT NULL DEFAULT '{}'::text[],
  flags TEXT[] NOT NULL DEFAULT '{}'::text[],
  delai_optimal_heures INTEGER,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Table du dictionnaire des règles d'urgence
CREATE TABLE public.dictionnaire_urgences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_type TEXT NOT NULL CHECK (rule_type IN ('test_override', 'keyword_rule', 'explicit_flag')),
  rule_key TEXT NOT NULL,
  urgence_niveau TEXT NOT NULL CHECK (urgence_niveau IN ('U0', 'U1', 'U2', 'U3')),
  score_weight INTEGER NOT NULL DEFAULT 1,
  deadline_hours INTEGER,
  reason TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Index pour améliorer les performances
CREATE INDEX idx_rules_outputs_doc_id ON public.rules_outputs(doc_id);
CREATE INDEX idx_dictionnaire_urgences_rule_type ON public.dictionnaire_urgences(rule_type);

-- RLS: Activer Row Level Security
ALTER TABLE public.rules_outputs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dictionnaire_preanalytiques ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dictionnaire_urgences ENABLE ROW LEVEL SECURITY;

-- Politique: Permettre la lecture publique pour les dictionnaires
CREATE POLICY "Allow public read on dictionnaire_preanalytiques"
  ON public.dictionnaire_preanalytiques
  FOR SELECT
  USING (true);

CREATE POLICY "Allow public read on dictionnaire_urgences"
  ON public.dictionnaire_urgences
  FOR SELECT
  USING (true);

-- Politique: Permettre toutes les opérations pour les utilisateurs authentifiés
CREATE POLICY "Allow all operations for authenticated users on rules_outputs"
  ON public.rules_outputs
  FOR ALL
  USING (true)
  WITH CHECK (true);

-- Insérer les consignes pré-analytiques pour les tests courants
INSERT INTO public.dictionnaire_preanalytiques (test_key, consignes, flags, delai_optimal_heures) VALUES
  ('glycemie', ARRAY['Jeûne de 8-12 heures', 'Pas de café, thé ou tabac', 'Eau autorisée'], ARRAY['contrainte_jeun'], 12),
  ('hemoglobine', ARRAY['Aucune contrainte particulière'], ARRAY[]::text[], NULL),
  ('creatinine', ARRAY['Éviter effort intense 24h avant'], ARRAY['pas_effort'], 24),
  ('cholesterol_total', ARRAY['Jeûne de 10-12 heures', 'Pas d''alcool 48h avant'], ARRAY['contrainte_jeun', 'pas_alcool'], 12),
  ('hdl', ARRAY['Jeûne de 10-12 heures', 'Pas d''alcool 48h avant'], ARRAY['contrainte_jeun', 'pas_alcool'], 12),
  ('ldl', ARRAY['Jeûne de 10-12 heures', 'Pas d''alcool 48h avant'], ARRAY['contrainte_jeun', 'pas_alcool'], 12),
  ('triglycerides', ARRAY['Jeûne strict de 12 heures', 'Pas d''alcool 72h avant'], ARRAY['contrainte_jeun', 'pas_alcool'], 12),
  ('tsh', ARRAY['Prélèvement le matin de préférence', 'Éviter effort intense'], ARRAY['horaire_impose', 'pas_effort'], NULL),
  ('ferritine', ARRAY['Aucune contrainte particulière'], ARRAY[]::text[], NULL),
  ('vitamine_d', ARRAY['Aucune contrainte particulière'], ARRAY[]::text[], NULL);

-- Insérer les règles d'urgence - Test Overrides (marqueurs urgents)
INSERT INTO public.dictionnaire_urgences (rule_type, rule_key, urgence_niveau, score_weight, deadline_hours, reason) VALUES
  -- U1: Urgence vitale immédiate (2h)
  ('test_override', 'troponine', 'U1', 10, 2, 'Marqueur cardiaque - suspicion infarctus'),
  ('test_override', 'bnp', 'U1', 10, 2, 'Marqueur insuffisance cardiaque aiguë'),
  ('test_override', 'lactate', 'U1', 10, 2, 'Marqueur choc/hypoxie tissulaire'),
  ('test_override', 'gaz_sang', 'U1', 10, 2, 'Analyse gaz du sang - détresse respiratoire'),
  
  -- U2: Urgence importante (6-12h)
  ('test_override', 'd_dimeres', 'U2', 7, 6, 'Suspicion embolie pulmonaire/TVP'),
  ('test_override', 'inr', 'U2', 7, 6, 'Anticoagulants - ajustement posologie'),
  ('test_override', 'crp_elevee', 'U2', 5, 12, 'Inflammation sévère'),
  ('test_override', 'hemoglobine_basse', 'U2', 6, 12, 'Anémie sévère'),
  
  -- U3: Urgence différée (24-48h)
  ('test_override', 'ecbu', 'U3', 3, 48, 'Infection urinaire symptomatique'),
  ('test_override', 'tsh_symptomes', 'U3', 3, 48, 'Dysthyroïdie symptomatique');

-- Insérer les règles d'urgence - Keywords (mots-clés dans le texte OCR)
INSERT INTO public.dictionnaire_urgences (rule_type, rule_key, urgence_niveau, score_weight, deadline_hours, reason) VALUES
  -- U1: Mots-clés urgence vitale
  ('keyword_rule', 'douleur thoracique', 'U1', 10, 2, 'Symptôme cardiaque aigu'),
  ('keyword_rule', 'dyspnee', 'U1', 10, 2, 'Détresse respiratoire'),
  ('keyword_rule', 'AVC', 'U1', 10, 1, 'Accident vasculaire cérébral'),
  ('keyword_rule', 'crise convulsive', 'U1', 10, 2, 'Urgence neurologique'),
  
  -- U2: Mots-clés urgence importante
  ('keyword_rule', 'aujourd''hui', 'U2', 6, 6, 'Indication temporelle urgente'),
  ('keyword_rule', 'urgent', 'U2', 8, 6, 'Mention explicite urgence'),
  ('keyword_rule', 'pre-op', 'U2', 7, 12, 'Bilan pré-opératoire'),
  ('keyword_rule', 'ATB', 'U2', 5, 12, 'Sous antibiotiques'),
  ('keyword_rule', 'fievre', 'U2', 6, 12, 'Syndrome fébrile'),
  
  -- U3: Mots-clés urgence différée
  ('keyword_rule', 'suivi', 'U3', 2, 48, 'Suivi de traitement'),
  ('keyword_rule', 'controle', 'U3', 2, 48, 'Contrôle thérapeutique');

-- Insérer les règles d'urgence - Explicit Flags (drapeaux explicites)
INSERT INTO public.dictionnaire_urgences (rule_type, rule_key, urgence_niveau, score_weight, deadline_hours, reason) VALUES
  ('explicit_flag', 'STAT', 'U1', 15, 2, 'Flag STAT dans ordonnance'),
  ('explicit_flag', 'URGENT', 'U2', 10, 6, 'Flag URGENT dans ordonnance'),
  ('explicit_flag', 'ASAP', 'U2', 10, 6, 'Flag ASAP dans ordonnance');