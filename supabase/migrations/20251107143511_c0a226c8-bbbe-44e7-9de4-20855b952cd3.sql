-- Migration: Final Build Pack v1 - Versioning & RGPD Automation
-- Date: 2025-01-07
-- Description: Ajoute le versioning du dictionnaire et configure les cron jobs RGPD

-- === 1. VERSIONING DICTIONNAIRE ===

CREATE TABLE IF NOT EXISTS dictionnaire_preanalytiques_versions (
  version TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  test_count INTEGER NOT NULL,
  metadata JSONB DEFAULT '{}'::jsonb,
  description TEXT
);

INSERT INTO dictionnaire_preanalytiques_versions (version, test_count, metadata, description)
VALUES 
  ('v1.0', 370, '{"source": "Initial import", "categories": ["hemato", "glycemie", "lipides", "renal", "hepatique", "thyroide"]}'::jsonb, 'Version initiale avec 370 tests biologiques standards'),
  ('v1.1', 460, '{"source": "Final Build Pack", "added_tests": 90, "new_categories": ["genetique", "allergologie", "auto_immunite", "microbiologie", "metabolisme", "endocrinologie", "hemato_specialisee"]}'::jsonb, 'Extension avec 90 tests spécialisés')
ON CONFLICT (version) DO NOTHING;

ALTER TABLE dictionnaire_preanalytiques 
ADD COLUMN IF NOT EXISTS version TEXT DEFAULT 'v1.0';

UPDATE dictionnaire_preanalytiques 
SET version = 'v1.0' 
WHERE version IS NULL OR version = '';

CREATE INDEX IF NOT EXISTS idx_preanalytiques_version ON dictionnaire_preanalytiques(version);

-- === 2. CRON JOBS RGPD ===

CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Désactiver les anciens jobs s'ils existent
DO $$
BEGIN
  PERFORM cron.unschedule('daily-rgpd-purge');
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- Job quotidien: Purge RGPD à 3h UTC
SELECT cron.schedule(
  'daily-rgpd-purge',
  '0 3 * * *',
  $$
  SELECT net.http_post(
    url := 'https://wdkfxozfdegviwkynjag.supabase.co/functions/v1/purge-sensitive-data',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indka2Z4b3pmZGVndml3a3luamFnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjI0NDEyMDgsImV4cCI6MjA3ODAxNzIwOH0.FYwnX8tPDFXESeDYdwo0B28-g58BbfrqWZH2-9HvfsU'
    ),
    body := jsonb_build_object(
      'trigger', 'cron',
      'timestamp', now()::text
    )
  );
  $$
);

DO $$
BEGIN
  PERFORM cron.unschedule('weekly-cleanup-realtime');
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- Job hebdomadaire: Cleanup realtime_ingestions dimanche 2h UTC
SELECT cron.schedule(
  'weekly-cleanup-realtime',
  '0 2 * * 0',
  $$
  DELETE FROM public.realtime_ingestions
  WHERE updated_at_utc < NOW() - INTERVAL '72 hours';
  $$
);