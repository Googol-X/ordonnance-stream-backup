-- Drop the existing restrictive policy
DROP POLICY IF EXISTS "allow_public_read_e2e_validation_logs_preprod" ON public.validation_logs;

-- Create a more flexible policy that allows all e2e_* validation types
CREATE POLICY "allow_public_read_e2e_validation_logs_preprod"
ON public.validation_logs
FOR SELECT
TO authenticated, anon
USING (
  validation_type LIKE 'e2e_%'
  AND EXISTS (
    SELECT 1 FROM public.system_config
    WHERE config_key = 'ENVIRONMENT' 
    AND config_value = 'PREPROD'
  )
);