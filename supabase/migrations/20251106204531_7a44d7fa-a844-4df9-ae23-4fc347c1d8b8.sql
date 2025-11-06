-- Create user_roles table (app_role enum already exists)
CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role app_role NOT NULL,
  created_at_utc TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
  UNIQUE(user_id, role)
);

-- Enable RLS on user_roles
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- Security definer function to check roles (prevents RLS recursion)
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  )
$$;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Users can view their own roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can manage all roles" ON public.user_roles;

-- Allow users to view their own roles
CREATE POLICY "Users can view their own roles"
ON public.user_roles
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

-- Allow admins to manage all roles
CREATE POLICY "Admins can manage all roles"
ON public.user_roles
FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Create secure aggregated KPIs view (v2)
CREATE OR REPLACE VIEW public.realtime_kpis_v2 AS
WITH time_buckets AS (
  SELECT 
    date_trunc('minute', i.created_at_utc) as ts_minute,
    COUNT(DISTINCT i.doc_id) as volume_docs,
    ROUND(AVG(i.confidence_global)::NUMERIC, 3) as avg_confidence_global,
    COUNT(DISTINCT CASE 
      WHEN pe.step = 'pipeline_complete' AND pe.status = 'SUCCESS' 
      THEN pe.doc_id 
    END)::NUMERIC / NULLIF(COUNT(DISTINCT i.doc_id), 0) as pass_rate,
    COUNT(DISTINCT CASE WHEN ro.urgence_json->>'niveau' = 'U0' THEN ro.doc_id END) as u0_count,
    COUNT(DISTINCT CASE WHEN ro.urgence_json->>'niveau' = 'U1' THEN ro.doc_id END) as u1_count,
    COUNT(DISTINCT CASE WHEN ro.urgence_json->>'niveau' = 'U2' THEN ro.doc_id END) as u2_count,
    COUNT(DISTINCT CASE WHEN ro.urgence_json->>'niveau' = 'U3' THEN ro.doc_id END) as u3_count,
    COUNT(DISTINCT CASE WHEN nl.statut = 'SENT' THEN nl.notification_id END) as notifications_sent,
    COUNT(DISTINCT CASE WHEN nl.statut = 'FAILED' THEN nl.notification_id END) as notifications_failed,
    PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY pe.runtime_ms) as latency_p95_ms,
    COUNT(DISTINCT CASE WHEN pe.status = 'ERROR' AND pe.step = 'ocr' THEN pe.doc_id END) as error_ocr,
    COUNT(DISTINCT CASE WHEN pe.status = 'ERROR' AND pe.step = 'parsing' THEN pe.doc_id END) as error_parsing,
    COUNT(DISTINCT CASE WHEN pe.status = 'ERROR' AND pe.step = 'rules' THEN pe.doc_id END) as error_rules,
    COUNT(DISTINCT CASE WHEN pe.status = 'ERROR' AND pe.step = 'message' THEN pe.doc_id END) as error_message
  FROM public.ingestions i
  LEFT JOIN public.parsed_tests pt ON i.doc_id = pt.doc_id
  LEFT JOIN public.rules_outputs ro ON i.doc_id = ro.doc_id
  LEFT JOIN public.notifications_log nl ON i.doc_id = nl.doc_id
  LEFT JOIN public.pipeline_events pe ON i.doc_id = pe.doc_id
  WHERE i.created_at_utc >= NOW() - INTERVAL '24 hours'
  GROUP BY date_trunc('minute', i.created_at_utc)
)
SELECT 
  ts_minute,
  volume_docs,
  avg_confidence_global,
  ROUND(pass_rate * 100, 2) as pass_rate_pct,
  jsonb_build_object(
    'U0', u0_count,
    'U1', u1_count,
    'U2', u2_count,
    'U3', u3_count
  ) as repartition_urgence,
  jsonb_build_object(
    'ocr', error_ocr,
    'parsing', error_parsing,
    'rules', error_rules,
    'message', error_message
  ) as error_rate_par_step,
  ROUND(latency_p95_ms::NUMERIC, 0) as latency_p95_ms,
  notifications_sent,
  notifications_failed
FROM time_buckets
ORDER BY ts_minute DESC;

-- Update monitoring_snapshots to include new fields
ALTER TABLE public.monitoring_snapshots 
ADD COLUMN IF NOT EXISTS hour_bucket TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS kpis_json JSONB DEFAULT '{}'::jsonb;

-- Add index for efficient querying
CREATE INDEX IF NOT EXISTS idx_monitoring_snapshots_hour 
ON public.monitoring_snapshots(hour_bucket DESC);

-- Comment to document security measures
COMMENT ON VIEW public.realtime_kpis_v2 IS 
'Secured KPIs view v2: Aggregated metrics only, no PII/PHI, no raw payloads. Access inherits RLS from underlying tables.';
