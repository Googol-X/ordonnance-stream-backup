-- Table pour stocker les dossiers patients finaux
CREATE TABLE public.dossiers_patient (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_id TEXT NOT NULL UNIQUE REFERENCES public.ingestions(doc_id) ON DELETE CASCADE,
  dossier_json JSONB NOT NULL,
  created_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Index pour améliorer les performances
CREATE INDEX idx_dossiers_patient_doc_id ON public.dossiers_patient(doc_id);
CREATE INDEX idx_dossiers_patient_created_at ON public.dossiers_patient(created_at_utc DESC);

-- RLS: Activer Row Level Security
ALTER TABLE public.dossiers_patient ENABLE ROW LEVEL SECURITY;

-- Politique: Permettre toutes les opérations pour les utilisateurs authentifiés
CREATE POLICY "Allow all operations for authenticated users on dossiers_patient"
  ON public.dossiers_patient
  FOR ALL
  USING (true)
  WITH CHECK (true);

-- Politique: Permettre la lecture publique (pour l'API)
CREATE POLICY "Allow public read on dossiers_patient"
  ON public.dossiers_patient
  FOR SELECT
  USING (true);