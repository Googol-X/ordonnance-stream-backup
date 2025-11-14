-- ========================================
-- PHASE 3 : Protection RLS Anti-Pollution
-- Trigger de validation pour audit_logs
-- ========================================

-- 1. Fonction trigger qui force la sanitization
CREATE OR REPLACE FUNCTION validate_audit_logs_sanitization()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Vérifier que le flag _sanitized est présent et true dans details_json
  IF NEW.details_json->>'_sanitized' IS NULL OR (NEW.details_json->>'_sanitized')::boolean = false THEN
    RAISE EXCEPTION 'BLOCKED: audit_logs insertion must be sanitized. Use audit() from _shared/audit.ts';
  END IF;

  -- Vérifier que _redactions est présent (peut être 0)
  IF NEW.details_json->>'_redactions' IS NULL THEN
    RAISE EXCEPTION 'BLOCKED: audit_logs insertion missing _redactions field';
  END IF;

  RETURN NEW;
END;
$$;

-- 2. Attacher le trigger à audit_logs
DROP TRIGGER IF EXISTS enforce_audit_sanitization ON public.audit_logs;
CREATE TRIGGER enforce_audit_sanitization
  BEFORE INSERT ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION validate_audit_logs_sanitization();

-- 3. Index pour monitoring
CREATE INDEX IF NOT EXISTS idx_audit_logs_sanitized 
ON public.audit_logs(((details_json->>'_sanitized')::boolean), created_at_utc)
WHERE (details_json->>'_sanitized')::boolean = true;

CREATE INDEX IF NOT EXISTS idx_audit_logs_redactions 
ON public.audit_logs(((details_json->>'_redactions')::integer))
WHERE (details_json->>'_redactions')::integer > 0;

-- 4. Fonction RPC pour calculer le taux de sanitization
CREATE OR REPLACE FUNCTION get_audit_sanitization_rate(days_back int DEFAULT 7)
RETURNS TABLE(
  sanitization_rate numeric,
  total_logs bigint,
  sanitized_logs bigint,
  total_redactions bigint,
  avg_redactions_per_log numeric
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    ROUND((COUNT(*) FILTER (WHERE (details_json->>'_sanitized')::boolean = true)::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 2) as sanitization_rate,
    COUNT(*) as total_logs,
    COUNT(*) FILTER (WHERE (details_json->>'_sanitized')::boolean = true) as sanitized_logs,
    SUM(COALESCE((details_json->>'_redactions')::integer, 0)) as total_redactions,
    ROUND(AVG(COALESCE((details_json->>'_redactions')::integer, 0)), 2) as avg_redactions_per_log
  FROM public.audit_logs
  WHERE created_at_utc > NOW() - (days_back || ' days')::INTERVAL;
END;
$$;