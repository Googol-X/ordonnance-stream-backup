-- Add missing _sanitization_applied column to rules_outputs table
-- This column tracks whether PII sanitization has been applied to the record

ALTER TABLE public.rules_outputs 
ADD COLUMN IF NOT EXISTS _sanitization_applied boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.rules_outputs._sanitization_applied IS 'Indicates whether PII sanitization has been applied to this record';
