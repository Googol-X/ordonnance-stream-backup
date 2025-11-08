-- Corriger la contrainte pipeline_events_step_check pour inclure tous les steps utilisés
ALTER TABLE pipeline_events 
DROP CONSTRAINT IF EXISTS pipeline_events_step_check;

ALTER TABLE pipeline_events 
ADD CONSTRAINT pipeline_events_step_check 
CHECK (step IN (
  'ingestion', 
  'ocr', 
  'parsing', 
  'rules',
  'rules_application',
  'message_final',
  'message_generation',
  'notification_urgency',
  'pipeline_complete', 
  'pipeline_failed'
));