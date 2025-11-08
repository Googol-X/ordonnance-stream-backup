-- Supprimer les anciennes règles si elles existent pour éviter les doublons
DELETE FROM dictionnaire_urgences WHERE rule_key IN ('troponine_i', 'd_dimeres', 'nt_probnp');

-- Ajouter règles d'urgence pour troponine_i (U1)
INSERT INTO dictionnaire_urgences (rule_key, rule_type, urgence_niveau, score_weight, deadline_hours, reason)
VALUES 
  ('troponine_i', 'test_override', 'U1', 100, 2, 'Troponine I élevée: suspicion SCA, prélèvement et interprétation urgents'),
  ('d_dimeres', 'test_override', 'U1', 90, 4, 'D-dimères: suspicion TVP/EP, bilan urgent requis'),
  ('nt_probnp', 'test_override', 'U1', 85, 6, 'NT-proBNP élevé: suspicion insuffisance cardiaque, évaluation urgente');

-- Mettre à jour les consignes de troponine_i
UPDATE dictionnaire_preanalytiques
SET consignes = ARRAY['Prélèvement immédiat', 'Patient au repos 15-30 min avant prélèvement', 'Éviter effort physique intense avant'],
    flags = ARRAY['urgence']
WHERE test_key = 'troponine_i';

-- Ajouter d_dimeres et nt_probnp au dictionnaire pré-analytique si absents
INSERT INTO dictionnaire_preanalytiques (test_key, consignes, flags, delai_optimal_heures, version)
VALUES 
  ('d_dimeres', ARRAY['Prélèvement immédiat', 'Patient au repos', 'Dosage en urgence < 2h'], ARRAY['urgence'], 2, 'v1.1'),
  ('nt_probnp', ARRAY['Prélèvement immédiat', 'Patient au repos', 'Conservation 4°C si délai'], ARRAY['urgence'], 4, 'v1.1')
ON CONFLICT (test_key) DO UPDATE SET
  consignes = EXCLUDED.consignes,
  flags = EXCLUDED.flags,
  delai_optimal_heures = EXCLUDED.delai_optimal_heures;