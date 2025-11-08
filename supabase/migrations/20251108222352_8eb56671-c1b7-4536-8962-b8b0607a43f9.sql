-- Fix search_path warnings pour les fonctions créées (avec CASCADE)

DROP FUNCTION IF EXISTS update_pilot_runs_updated_at() CASCADE;
CREATE OR REPLACE FUNCTION update_pilot_runs_updated_at()
RETURNS TRIGGER 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at_utc = now();
  RETURN NEW;
END;
$$;

-- Recréer le trigger
CREATE TRIGGER trigger_update_pilot_runs_updated_at
  BEFORE UPDATE ON public.pilot_shadow_runs
  FOR EACH ROW
  EXECUTE FUNCTION update_pilot_runs_updated_at();

DROP FUNCTION IF EXISTS calculate_config_hash(jsonb);
CREATE OR REPLACE FUNCTION calculate_config_hash(snapshot jsonb)
RETURNS text 
LANGUAGE plpgsql
IMMUTABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  hash_input text;
BEGIN
  hash_input := snapshot::text;
  RETURN 'sha256:' || substr(md5(hash_input), 1, 16);
END;
$$;