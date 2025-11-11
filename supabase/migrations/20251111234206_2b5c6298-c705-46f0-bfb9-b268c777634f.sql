-- Create demo document for public access testing

-- Clean existing demo data first
DELETE FROM dossiers_patient WHERE doc_id = 'demo-001';
DELETE FROM rules_outputs WHERE doc_id = 'demo-001';
DELETE FROM parsed_tests WHERE doc_id = 'demo-001';
DELETE FROM ingestions WHERE doc_id = 'demo-001';

-- Insert demo ingestion
INSERT INTO ingestions (
  doc_id, 
  created_at_utc, 
  review_status, 
  confidence_global, 
  storage_uri,
  status,
  ocr_vendor,
  pages,
  runtime_ms
) VALUES (
  'demo-001', 
  NOW(), 
  'VALIDATED', 
  0.95, 
  'demo/ordonnance-demo.jpg',
  'SUCCESS',
  'google_vision',
  1,
  2500
);

-- Add parsed tests for demo
INSERT INTO parsed_tests (
  doc_id, 
  tests_json, 
  stats_json
) VALUES (
  'demo-001', 
  '[
    {"test_key": "NFS", "canonical_name": "Numération Formule Sanguine", "confidence": 0.96},
    {"test_key": "CREATININE", "canonical_name": "Créatinine", "confidence": 0.94},
    {"test_key": "GLYCEMIE", "canonical_name": "Glycémie à jeun", "confidence": 0.95}
  ]'::jsonb,
  '{"scanned_lines": 10, "avg_confidence": 0.95}'::jsonb
);

-- Add rules output for demo
INSERT INTO rules_outputs (
  doc_id, 
  urgence_json, 
  consignes_json, 
  message_patient,
  flags_json
) VALUES (
  'demo-001',
  '{"niveau": "U0", "reason": "Analyses de routine", "deadline_hours": null}'::jsonb,
  '["Être à jeun depuis 12 heures", "Éviter l''alcool 24h avant", "Apporter votre carte vitale"]'::jsonb,
  'Votre ordonnance a été analysée avec succès. Présentez-vous au laboratoire avec ce dossier et votre carte vitale.',
  '[]'::jsonb
);

-- Add patient dossier for demo
INSERT INTO dossiers_patient (
  doc_id,
  dossier_json
) VALUES (
  'demo-001',
  '{
    "doc_id": "demo-001",
    "message_text": "Votre ordonnance a été analysée avec succès. Présentez-vous au laboratoire avec ce dossier et votre carte vitale.",
    "urgence": {
      "niveau": "U0",
      "reason": "Analyses de routine"
    },
    "consignes": [
      "Être à jeun depuis 12 heures",
      "Éviter l''alcool 24h avant",
      "Apporter votre carte vitale"
    ],
    "tests_extraits": [
      {"test_key": "NFS", "canonical_name": "Numération Formule Sanguine", "confidence": 0.96},
      {"test_key": "CREATININE", "canonical_name": "Créatinine", "confidence": 0.94},
      {"test_key": "GLYCEMIE", "canonical_name": "Glycémie à jeun", "confidence": 0.95}
    ]
  }'::jsonb
);