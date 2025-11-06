-- Drop the authenticated-only policies
DROP POLICY IF EXISTS "Allow authenticated inserts on ocr_payloads for testing" ON public.ocr_payloads;
DROP POLICY IF EXISTS "Allow authenticated select on ocr_payloads for testing" ON public.ocr_payloads;

-- Create public policies for testing (TEMPORARY - for test environment only)
CREATE POLICY "Allow public inserts on ocr_payloads for testing"
ON public.ocr_payloads
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Allow public select on ocr_payloads for testing"
ON public.ocr_payloads
FOR SELECT
USING (true);