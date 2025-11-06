-- Create review_drafts table for storing work in progress
CREATE TABLE public.review_drafts (
  draft_id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  doc_id TEXT NOT NULL,
  tests_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  urgency_override JSONB,
  consignes_override JSONB,
  updated_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  user_id TEXT,
  UNIQUE(doc_id)
);

-- Create review_audit table for tracking all operator actions
CREATE TABLE public.review_audit (
  audit_id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  doc_id TEXT NOT NULL,
  action_type TEXT NOT NULL,
  before_json JSONB,
  after_json JSONB,
  field_name TEXT,
  justification TEXT,
  timestamp_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  user_id TEXT
);

-- Add review status to ingestions table
ALTER TABLE public.ingestions 
ADD COLUMN IF NOT EXISTS review_status TEXT DEFAULT 'PENDING',
ADD COLUMN IF NOT EXISTS reviewed_by TEXT,
ADD COLUMN IF NOT EXISTS reviewed_at_utc TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

-- Enable RLS
ALTER TABLE public.review_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_audit ENABLE ROW LEVEL SECURITY;

-- RLS Policies for review_drafts
CREATE POLICY "Allow all operations for authenticated users on review_drafts"
ON public.review_drafts
FOR ALL
USING (true)
WITH CHECK (true);

-- RLS Policies for review_audit
CREATE POLICY "Allow all operations for authenticated users on review_audit"
ON public.review_audit
FOR ALL
USING (true)
WITH CHECK (true);

CREATE POLICY "Allow public read on review_audit"
ON public.review_audit
FOR SELECT
USING (true);

-- Create index for faster lookups
CREATE INDEX idx_review_drafts_doc_id ON public.review_drafts(doc_id);
CREATE INDEX idx_review_audit_doc_id ON public.review_audit(doc_id);
CREATE INDEX idx_ingestions_review_status ON public.ingestions(review_status);