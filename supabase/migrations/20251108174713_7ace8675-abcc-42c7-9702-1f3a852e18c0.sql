-- Allow public read access to E2E reports only
CREATE POLICY "Public read for E2E reports"
ON public.preprod_reports
FOR SELECT
USING (report_type = 'e2e_4channels');