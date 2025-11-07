-- Allow anonymous users to read ENVIRONMENT config for RLS validation
-- This is required for storage RLS policies to check the environment in PREPROD mode
CREATE POLICY "allow_anon_read_environment"
ON public.system_config
FOR SELECT
TO anon
USING (
  config_key = 'ENVIRONMENT'
);