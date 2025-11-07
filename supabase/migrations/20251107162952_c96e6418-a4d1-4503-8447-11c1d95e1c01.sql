-- Add policy to allow TEST- documents to insert into realtime_ingestions in PREPROD
CREATE POLICY "allow_test_realtime_inserts_preprod"
ON realtime_ingestions
FOR INSERT
WITH CHECK (
  doc_id LIKE 'TEST-%'
  AND EXISTS (
    SELECT 1 FROM system_config
    WHERE config_key = 'ENVIRONMENT'
    AND config_value = 'PREPROD'
  )
);