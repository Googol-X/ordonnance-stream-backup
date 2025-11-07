-- Create intake_sources table
CREATE TABLE public.intake_sources (
  intake_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_id TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('camera', 'manual_upload', 'email_inbox', 'whatsapp_mms')),
  from_hash TEXT,
  storage_uri TEXT NOT NULL,
  metadata_json JSONB DEFAULT '{}',
  created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_intake_sources_doc_id ON public.intake_sources(doc_id);
CREATE INDEX idx_intake_sources_source ON public.intake_sources(source);
CREATE INDEX idx_intake_sources_created_at ON public.intake_sources(created_at_utc DESC);

-- RLS policies for intake_sources
ALTER TABLE public.intake_sources ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin and operators can read intake_sources"
ON public.intake_sources
FOR SELECT
USING (
  has_role(auth.uid(), 'admin'::app_role) OR 
  has_role(auth.uid(), 'operator'::app_role) OR 
  has_role(auth.uid(), 'reviewer'::app_role)
);

CREATE POLICY "System can insert intake_sources"
ON public.intake_sources
FOR INSERT
WITH CHECK (true);

-- Create realtime_ingestions table
CREATE TABLE public.realtime_ingestions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_id TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('WAITING', 'RUNNING', 'DONE', 'FAILED', 'REVIEW')),
  step TEXT CHECK (step IN ('ingestion', 'ocr', 'parsing', 'rules', 'message', 'notify')),
  runtime_ms INTEGER,
  confidence_global NUMERIC,
  urgence_niveau TEXT,
  error_code TEXT,
  error_message TEXT,
  metadata_json JSONB DEFAULT '{}',
  updated_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_realtime_ingestions_updated_at ON public.realtime_ingestions(updated_at_utc DESC);
CREATE INDEX idx_realtime_ingestions_status ON public.realtime_ingestions(status);
CREATE INDEX idx_realtime_ingestions_source ON public.realtime_ingestions(source);
CREATE INDEX idx_realtime_ingestions_doc_id ON public.realtime_ingestions(doc_id);

-- Trigger for auto-update updated_at_utc
CREATE TRIGGER update_realtime_ingestions_updated_at
  BEFORE UPDATE ON public.realtime_ingestions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_patients_updated_at();

-- RLS policies for realtime_ingestions
ALTER TABLE public.realtime_ingestions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public can read realtime_ingestions"
ON public.realtime_ingestions
FOR SELECT
USING (true);

CREATE POLICY "System can insert realtime_ingestions"
ON public.realtime_ingestions
FOR INSERT
WITH CHECK (true);

CREATE POLICY "System can update realtime_ingestions"
ON public.realtime_ingestions
FOR UPDATE
USING (true);

-- Cleanup function for old realtime_ingestions
CREATE OR REPLACE FUNCTION public.cleanup_old_realtime_ingestions()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.realtime_ingestions
  WHERE updated_at_utc < NOW() - INTERVAL '72 hours';
END;
$$;

-- Enable Realtime for realtime_ingestions
ALTER PUBLICATION supabase_realtime ADD TABLE public.realtime_ingestions;