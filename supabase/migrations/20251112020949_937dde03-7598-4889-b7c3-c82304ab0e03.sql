-- ==========================================
-- OCR COST MONITORING - HDS COMPLIANT (v2)
-- Migration complète avec gestion des conflits
-- ==========================================

-- 1️⃣ TABLE: ocr_usage_tracking
CREATE TABLE IF NOT EXISTS public.ocr_usage_tracking (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  month_period DATE NOT NULL,
  provider TEXT NOT NULL DEFAULT 'google',
  document_count INTEGER NOT NULL DEFAULT 0,
  free_tier_remaining INTEGER NOT NULL DEFAULT 1000,
  cost_usd NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  last_alert_threshold INTEGER DEFAULT NULL,
  created_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  
  CONSTRAINT unique_month_provider UNIQUE(month_period, provider)
);

-- Index
CREATE INDEX IF NOT EXISTS idx_ocr_usage_month ON public.ocr_usage_tracking(month_period DESC);
CREATE INDEX IF NOT EXISTS idx_ocr_usage_provider ON public.ocr_usage_tracking(provider);

-- Commentaires HDS
COMMENT ON TABLE public.ocr_usage_tracking IS 'HDS: Tracking mensuel des coûts OCR - Conforme exigences de traçabilité';

-- 2️⃣ RLS POLICIES (avec DROP avant CREATE)
ALTER TABLE public.ocr_usage_tracking ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can manage ocr_usage_tracking" ON public.ocr_usage_tracking;
CREATE POLICY "Admins can manage ocr_usage_tracking"
  ON public.ocr_usage_tracking FOR ALL
  USING (has_role(auth.uid(), 'admin'))
  WITH CHECK (has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Service role can manage ocr_usage_tracking" ON public.ocr_usage_tracking;
CREATE POLICY "Service role can manage ocr_usage_tracking"
  ON public.ocr_usage_tracking FOR ALL
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Reviewers can read ocr_usage_tracking" ON public.ocr_usage_tracking;
CREATE POLICY "Reviewers can read ocr_usage_tracking"
  ON public.ocr_usage_tracking FOR SELECT
  USING (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'reviewer') OR has_role(auth.uid(), 'operator'));

-- 3️⃣ TRIGGER FUNCTION
CREATE OR REPLACE FUNCTION public.increment_ocr_usage()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_month DATE;
  ocr_provider TEXT;
BEGIN
  current_month := DATE_TRUNC('month', NEW.created_at_utc)::DATE;
  ocr_provider := COALESCE(NEW.payload_json->>'provider', 'google');
  
  IF ocr_provider = 'mock' THEN
    RETURN NEW;
  END IF;
  
  INSERT INTO public.ocr_usage_tracking (
    month_period, provider, document_count, free_tier_remaining, cost_usd, updated_at_utc
  ) VALUES (
    current_month, ocr_provider, 1, 999, 0.00, NOW()
  )
  ON CONFLICT (month_period, provider) 
  DO UPDATE SET
    document_count = ocr_usage_tracking.document_count + 1,
    free_tier_remaining = GREATEST(0, 1000 - (ocr_usage_tracking.document_count + 1)),
    cost_usd = CASE
      WHEN (ocr_usage_tracking.document_count + 1) <= 1000 THEN 0.00
      ELSE ROUND(((ocr_usage_tracking.document_count + 1) - 1000) * 0.0015, 2)
    END,
    updated_at_utc = NOW();
  
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS ocr_usage_increment_trigger ON public.ocr_payloads;
CREATE TRIGGER ocr_usage_increment_trigger
  AFTER INSERT ON public.ocr_payloads
  FOR EACH ROW
  EXECUTE FUNCTION public.increment_ocr_usage();

-- 4️⃣ VUE: hds_kpis_ocr_summary
CREATE OR REPLACE VIEW public.hds_kpis_ocr_summary AS
SELECT 
  month_period, provider, document_count, free_tier_remaining, cost_usd,
  ROUND((document_count::NUMERIC / 1000) * 100, 1) as usage_percentage,
  CASE 
    WHEN document_count < 800 THEN 'OK'
    WHEN document_count < 900 THEN 'WARNING'
    WHEN document_count < 1000 THEN 'CRITICAL'
    ELSE 'EXCEEDED'
  END as status,
  last_alert_threshold, updated_at_utc
FROM public.ocr_usage_tracking
WHERE month_period = DATE_TRUNC('month', NOW())::DATE;

-- 5️⃣ UPDATE system_alerts
DO $$
BEGIN
  ALTER TABLE public.system_alerts DROP CONSTRAINT IF EXISTS system_alerts_alert_type_check;
  ALTER TABLE public.system_alerts ADD CONSTRAINT system_alerts_alert_type_check
  CHECK (alert_type IN (
    'ocr_consecutive_errors', 'parsing_recurring_errors', 'low_confidence_spike', 
    'critical_urgency', 'slow_processing',
    'ocr_cost_80_percent', 'ocr_cost_90_percent', 'ocr_cost_95_percent', 
    'ocr_cost_100_percent', 'ocr_cost_exceeded'
  ));
END $$;

-- 6️⃣ FONCTION get_ocr_cost_summary
CREATE OR REPLACE FUNCTION public.get_ocr_cost_summary()
RETURNS TABLE(
  current_month DATE, documents_used INTEGER, free_remaining INTEGER,
  cost_usd NUMERIC, usage_pct NUMERIC, status TEXT, alerts_active BIGINT
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    u.month_period, u.document_count, u.free_tier_remaining, u.cost_usd,
    ROUND((u.document_count::NUMERIC / 1000) * 100, 1) as usage_pct,
    CASE 
      WHEN u.document_count < 800 THEN 'OK'
      WHEN u.document_count < 900 THEN 'WARNING'
      WHEN u.document_count < 1000 THEN 'CRITICAL'
      ELSE 'EXCEEDED'
    END as status,
    (SELECT COUNT(*) FROM public.system_alerts WHERE alert_type LIKE 'ocr_cost%' AND resolved = false) as alerts_active
  FROM public.ocr_usage_tracking u
  WHERE u.month_period = DATE_TRUNC('month', NOW())::DATE AND u.provider = 'google'
  LIMIT 1;
END;
$$;

-- 7️⃣ INITIALISATION
INSERT INTO public.ocr_usage_tracking (month_period, provider, document_count, free_tier_remaining, cost_usd)
VALUES (DATE_TRUNC('month', NOW())::DATE, 'google', 0, 1000, 0.00)
ON CONFLICT (month_period, provider) DO NOTHING;