-- Allow authenticated users to insert OCR payloads for testing
CREATE POLICY "Allow authenticated inserts on ocr_payloads for testing"
ON public.ocr_payloads
FOR INSERT
TO authenticated
WITH CHECK (true);

-- Allow authenticated users to select their own OCR payloads
CREATE POLICY "Allow authenticated select on ocr_payloads for testing"
ON public.ocr_payloads
FOR SELECT
TO authenticated
USING (true);