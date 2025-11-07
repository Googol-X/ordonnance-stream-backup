-- Allow public read access to E2E validation logs in PREPROD
CREATE POLICY "allow_public_read_e2e_validation_logs_preprod"
ON public.validation_logs
FOR SELECT
TO authenticated, anon
USING (
  validation_type IN ('e2e_x4', 'e2e_x4_preprod_v2', 'e2e_tests')
  AND EXISTS (
    SELECT 1 FROM public.system_config
    WHERE config_key = 'ENVIRONMENT' 
    AND config_value = 'PREPROD'
  )
);

-- Enable realtime for validation_logs table
ALTER PUBLICATION supabase_realtime ADD TABLE validation_logs;