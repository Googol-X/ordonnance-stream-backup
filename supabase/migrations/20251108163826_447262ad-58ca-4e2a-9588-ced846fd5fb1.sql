-- Corriger le constraint severity pour accepter les valeurs utilisées par le code
ALTER TABLE pipeline_events DROP CONSTRAINT IF EXISTS pipeline_events_severity_check;

-- Ajouter un nouveau constraint avec les valeurs correctes (case-insensitive et incluant ERROR)
ALTER TABLE pipeline_events ADD CONSTRAINT pipeline_events_severity_check 
  CHECK (severity IS NULL OR LOWER(severity) IN ('info', 'warning', 'error', 'critical'));