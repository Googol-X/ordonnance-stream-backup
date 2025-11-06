-- Create system_config table for environment configuration
CREATE TABLE IF NOT EXISTS public.system_config (
  config_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  config_key text NOT NULL UNIQUE,
  config_value text NOT NULL,
  config_type text NOT NULL DEFAULT 'string', -- 'string', 'boolean', 'integer'
  environment text NOT NULL DEFAULT 'PREPROD',
  updated_at_utc timestamp with time zone NOT NULL DEFAULT now(),
  updated_by text,
  description text
);

-- Create circuit_breaker_state table
CREATE TABLE IF NOT EXISTS public.circuit_breaker_state (
  breaker_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  breaker_name text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'CLOSED', -- 'CLOSED', 'OPEN', 'HALF_OPEN'
  failure_count integer NOT NULL DEFAULT 0,
  last_failure_at timestamp with time zone,
  opened_at timestamp with time zone,
  last_success_at timestamp with time zone,
  threshold_failures integer NOT NULL DEFAULT 5,
  reset_timeout_seconds integer NOT NULL DEFAULT 300,
  metadata_json jsonb DEFAULT '{}'::jsonb,
  created_at_utc timestamp with time zone NOT NULL DEFAULT now(),
  updated_at_utc timestamp with time zone NOT NULL DEFAULT now()
);

-- Create production_alerts table
CREATE TABLE IF NOT EXISTS public.production_alerts (
  alert_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_type text NOT NULL, -- 'OCR_FAILURE', 'PARSING_DEGRADED', 'NOTIFICATION_FAILED', etc.
  severity text NOT NULL, -- 'INFO', 'WARNING', 'CRITICAL'
  message text NOT NULL,
  status text NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE', 'ACKNOWLEDGED', 'RESOLVED'
  metadata_json jsonb DEFAULT '{}'::jsonb,
  created_at_utc timestamp with time zone NOT NULL DEFAULT now(),
  acknowledged_at timestamp with time zone,
  acknowledged_by text,
  resolved_at timestamp with time zone
);

-- Enable RLS
ALTER TABLE public.system_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.circuit_breaker_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_alerts ENABLE ROW LEVEL SECURITY;

-- RLS Policies for system_config
CREATE POLICY "Admin can manage system_config"
  ON public.system_config
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Operators can read system_config"
  ON public.system_config
  FOR SELECT
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operator'::app_role) OR has_role(auth.uid(), 'reviewer'::app_role));

-- RLS Policies for circuit_breaker_state
CREATE POLICY "Admin can manage circuit_breaker_state"
  ON public.circuit_breaker_state
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Operators can read circuit_breaker_state"
  ON public.circuit_breaker_state
  FOR SELECT
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operator'::app_role) OR has_role(auth.uid(), 'reviewer'::app_role));

-- RLS Policies for production_alerts
CREATE POLICY "Admin can manage production_alerts"
  ON public.production_alerts
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Operators can read production_alerts"
  ON public.production_alerts
  FOR SELECT
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operator'::app_role) OR has_role(auth.uid(), 'reviewer'::app_role));

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_system_config_key ON public.system_config(config_key);
CREATE INDEX IF NOT EXISTS idx_system_config_env ON public.system_config(environment);
CREATE INDEX IF NOT EXISTS idx_circuit_breaker_name ON public.circuit_breaker_state(breaker_name);
CREATE INDEX IF NOT EXISTS idx_circuit_breaker_status ON public.circuit_breaker_state(status);
CREATE INDEX IF NOT EXISTS idx_production_alerts_type ON public.production_alerts(alert_type);
CREATE INDEX IF NOT EXISTS idx_production_alerts_status ON public.production_alerts(status);
CREATE INDEX IF NOT EXISTS idx_production_alerts_severity ON public.production_alerts(severity);

-- Insert default system configuration
INSERT INTO public.system_config (config_key, config_value, config_type, environment, description) VALUES
  ('ENVIRONMENT', 'PREPROD', 'string', 'PREPROD', 'Current system environment'),
  ('LOG_LEVEL', 'INFO', 'string', 'PREPROD', 'Logging level'),
  ('ENABLE_AUDIT_LOGS', 'true', 'boolean', 'PREPROD', 'Enable audit logging'),
  ('NOTIF_DRY_RUN', 'true', 'boolean', 'PREPROD', 'Notification dry run mode'),
  ('CIRCUIT_BREAKER_ENABLED', 'true', 'boolean', 'PREPROD', 'Enable circuit breakers')
ON CONFLICT (config_key) DO NOTHING;

-- Initialize circuit breakers
INSERT INTO public.circuit_breaker_state (breaker_name, threshold_failures, reset_timeout_seconds, metadata_json) VALUES
  ('ocr_vendor', 5, 300, '{"description": "OCR vendor availability"}'),
  ('parsing_quality', 10, 600, '{"description": "Parsing quality threshold", "min_pass_rate": 70}'),
  ('notification_delivery', 10, 300, '{"description": "Notification delivery success rate"}'),
  ('urgency_anomaly', 5, 900, '{"description": "Urgency U1 anomaly detection", "max_u1_rate": 20}')
ON CONFLICT (breaker_name) DO NOTHING;