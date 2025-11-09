-- ============================================================================
-- MIGRATION: HDS-Ready Security Hardening (v5 - Safe migration)
-- ============================================================================

-- ============================================================================
-- 1. UPDATE existing audit_logs TABLE
-- ============================================================================
ALTER TABLE public.audit_logs 
  ADD COLUMN IF NOT EXISTS function_name TEXT,
  ADD COLUMN IF NOT EXISTS action TEXT,
  ADD COLUMN IF NOT EXISTS doc_id TEXT,
  ADD COLUMN IF NOT EXISTS success BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS error_message TEXT,
  ADD COLUMN IF NOT EXISTS metadata_json JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS duration_ms INTEGER;

-- Rename user_id to actor_user_id
DO $$ 
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' AND table_name = 'audit_logs' AND column_name = 'user_id'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' AND table_name = 'audit_logs' AND column_name = 'actor_user_id'
  ) THEN
    ALTER TABLE public.audit_logs RENAME COLUMN user_id TO actor_user_id;
  END IF;
END $$;

-- Migrate event column
DO $$ 
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' AND table_name = 'audit_logs' AND column_name = 'event'
  ) THEN
    UPDATE public.audit_logs SET function_name = event WHERE function_name IS NULL;
    UPDATE public.audit_logs SET action = 'legacy_event' WHERE action IS NULL;
  END IF;
END $$;

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at_utc DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs(actor_user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_doc_id ON public.audit_logs(doc_id) WHERE doc_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_audit_logs_function ON public.audit_logs(function_name);

-- Enable RLS
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Update RLS Policies
DROP POLICY IF EXISTS "Admins can read all audit logs" ON public.audit_logs;
CREATE POLICY "Admins can read all audit logs" 
  ON public.audit_logs FOR SELECT
  USING (has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Service can insert audit logs" ON public.audit_logs;
CREATE POLICY "Service can insert audit logs" 
  ON public.audit_logs FOR INSERT
  WITH CHECK (true);

DROP POLICY IF EXISTS "Users can read their own audit logs" ON public.audit_logs;
CREATE POLICY "Users can read their own audit logs" 
  ON public.audit_logs FOR SELECT
  USING (actor_user_id = auth.uid());

-- ============================================================================
-- 2. CREATE rate_limit_counters TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.rate_limit_counters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT NOT NULL UNIQUE,
  count INTEGER NOT NULL DEFAULT 1,
  window_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_key ON public.rate_limit_counters(key);
CREATE INDEX IF NOT EXISTS idx_rate_limit_expires ON public.rate_limit_counters(expires_at);

ALTER TABLE public.rate_limit_counters ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role manages rate limits" ON public.rate_limit_counters;
CREATE POLICY "Service role manages rate limits"
  ON public.rate_limit_counters FOR ALL
  USING (true)
  WITH CHECK (true);

-- ============================================================================
-- 3. UPDATE document_access TABLE
-- ============================================================================
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' AND table_name = 'document_access' AND column_name = 'role'
  ) THEN
    ALTER TABLE public.document_access 
    ADD COLUMN role TEXT DEFAULT 'review' CHECK (role IN ('owner', 'review', 'admin'));
  END IF;
END $$;

-- Drop has_document_access function CASCADE (will drop dependent policies)
DROP FUNCTION IF EXISTS public.has_document_access(TEXT, UUID, TEXT) CASCADE;

-- Recreate has_document_access function
CREATE OR REPLACE FUNCTION public.has_document_access(
  _doc_id TEXT,
  _user_id UUID,
  _required_access TEXT DEFAULT 'review'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  user_access TEXT;
BEGIN
  IF has_role(_user_id, 'admin') THEN
    RETURN TRUE;
  END IF;

  SELECT da.access_type INTO user_access
  FROM public.document_access da
  WHERE da.doc_id = _doc_id
    AND da.user_id = _user_id
    AND (da.expires_at IS NULL OR da.expires_at > NOW())
  ORDER BY 
    CASE da.access_type 
      WHEN 'admin' THEN 3
      WHEN 'write' THEN 2
      WHEN 'review' THEN 2
      WHEN 'read' THEN 1
      ELSE 0
    END DESC
  LIMIT 1;

  IF user_access IS NULL THEN
    RETURN FALSE;
  END IF;

  RETURN (user_access IN ('admin', 'write', 'review', 'read') AND _required_access = 'review')
         OR (user_access IN ('admin', 'write') AND _required_access = 'write')
         OR (user_access = 'admin' AND _required_access = 'admin');
END;
$$;

-- Recreate RLS policies that were dropped by CASCADE
CREATE POLICY "Users with document access can read dossiers"
  ON public.dossiers_patient FOR SELECT
  USING (has_document_access(doc_id, auth.uid(), 'review') OR has_role(auth.uid(), 'admin'));

CREATE POLICY "Users with document access can read ocr_payloads"
  ON public.ocr_payloads FOR SELECT
  USING (has_document_access(doc_id, auth.uid(), 'review') OR has_role(auth.uid(), 'admin'));

CREATE POLICY "Users with document access can read parsed_tests"
  ON public.parsed_tests FOR SELECT
  USING (has_document_access(doc_id, auth.uid(), 'review') OR has_role(auth.uid(), 'admin'));

CREATE POLICY "Users with document access can read ingestions"
  ON public.ingestions FOR SELECT
  USING (has_document_access(doc_id, auth.uid(), 'review') OR has_role(auth.uid(), 'admin'));

CREATE POLICY "Users with document access can read pipeline_events"
  ON public.ingestions FOR SELECT
  USING (has_document_access(doc_id, auth.uid(), 'review') OR has_role(auth.uid(), 'admin'));

-- Update trigger
CREATE OR REPLACE FUNCTION public.auto_grant_document_access()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.document_access (doc_id, user_id, access_type, role, assigned_by)
  SELECT 
    NEW.doc_id,
    ur.user_id,
    'review',
    'review',
    NULL
  FROM public.user_roles ur
  WHERE ur.role IN ('reviewer', 'operator')
  ON CONFLICT (doc_id, user_id, access_type) DO NOTHING;
  
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_auto_grant_access ON public.ingestions;
CREATE TRIGGER trigger_auto_grant_access
  AFTER INSERT ON public.ingestions
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_grant_document_access();

-- ============================================================================
-- 4. INDEXES for performance
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_document_access_doc_id ON public.document_access(doc_id);
CREATE INDEX IF NOT EXISTS idx_document_access_user_id ON public.document_access(user_id);
CREATE INDEX IF NOT EXISTS idx_document_access_expires ON public.document_access(expires_at) WHERE expires_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ingestions_doc_id ON public.ingestions(doc_id);

-- ============================================================================
-- 5. FUNCTION for rate limiting
-- ============================================================================
CREATE OR REPLACE FUNCTION public.check_rate_limit(
  _key TEXT,
  _limit INTEGER,
  _window_seconds INTEGER DEFAULT 3600
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_count INTEGER;
BEGIN
  DELETE FROM public.rate_limit_counters WHERE expires_at < NOW();

  SELECT count INTO current_count
  FROM public.rate_limit_counters
  WHERE key = _key;

  IF current_count IS NULL THEN
    INSERT INTO public.rate_limit_counters (key, count, window_start, expires_at)
    VALUES (_key, 1, NOW(), NOW() + (_window_seconds || ' seconds')::INTERVAL);
    RETURN TRUE;
  ELSIF current_count < _limit THEN
    UPDATE public.rate_limit_counters
    SET count = count + 1
    WHERE key = _key;
    RETURN TRUE;
  ELSE
    RETURN FALSE;
  END IF;
END;
$$;