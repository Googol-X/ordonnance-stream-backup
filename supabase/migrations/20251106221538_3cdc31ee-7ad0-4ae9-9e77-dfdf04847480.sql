-- Create incidents table for incident tracking and resolution
CREATE TABLE public.incidents (
  incident_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_type TEXT NOT NULL, -- 'OCR', 'PARSING', 'NOTIFICATIONS', 'RGPD'
  severity TEXT NOT NULL, -- 'INFO', 'WARNING', 'CRITICAL'
  status TEXT NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE', 'INVESTIGATING', 'RESOLVED', 'ARCHIVED'
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  symptoms_json JSONB DEFAULT '{}'::jsonb,
  metrics_json JSONB DEFAULT '{}'::jsonb,
  actions_taken JSONB DEFAULT '[]'::jsonb,
  resolution_notes TEXT,
  detected_at_utc TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at_utc TIMESTAMPTZ,
  resolved_by TEXT,
  created_at_utc TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at_utc TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.incidents ENABLE ROW LEVEL SECURITY;

-- Operators can read incidents
CREATE POLICY "Operators can read incidents"
ON public.incidents
FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'admin'::app_role) OR 
  has_role(auth.uid(), 'operator'::app_role) OR 
  has_role(auth.uid(), 'reviewer'::app_role)
);

-- Admin can manage incidents
CREATE POLICY "Admin can manage incidents"
ON public.incidents
FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Operators can update status and add comments
CREATE POLICY "Operators can update incidents"
ON public.incidents
FOR UPDATE
TO authenticated
USING (
  has_role(auth.uid(), 'admin'::app_role) OR 
  has_role(auth.uid(), 'operator'::app_role)
)
WITH CHECK (
  has_role(auth.uid(), 'admin'::app_role) OR 
  has_role(auth.uid(), 'operator'::app_role)
);

-- Create indexes
CREATE INDEX idx_incidents_type_status ON public.incidents(incident_type, status);
CREATE INDEX idx_incidents_severity_detected ON public.incidents(severity, detected_at_utc DESC);
CREATE INDEX idx_incidents_status ON public.incidents(status) WHERE status = 'ACTIVE';