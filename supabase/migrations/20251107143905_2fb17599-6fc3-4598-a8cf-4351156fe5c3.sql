-- Table pour stocker les logs de validation
CREATE TABLE IF NOT EXISTS validation_logs (
  validation_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  validation_type text NOT NULL,
  validation_report jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL,
  created_at_utc timestamp with time zone NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE validation_logs ENABLE ROW LEVEL SECURITY;

-- Policies
CREATE POLICY "Admin can manage validation_logs" 
ON validation_logs 
FOR ALL 
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Operators can read validation_logs" 
ON validation_logs 
FOR SELECT 
USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operator'::app_role) OR has_role(auth.uid(), 'reviewer'::app_role));