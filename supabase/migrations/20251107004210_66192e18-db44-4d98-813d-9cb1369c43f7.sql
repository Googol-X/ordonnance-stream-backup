-- Fix RLS policies for dict_import_reports to allow inserts from authenticated users
DROP POLICY IF EXISTS "Allow authenticated users to manage dict_import_reports" ON public.dict_import_reports;
DROP POLICY IF EXISTS "Public read access to dict_import_reports" ON public.dict_import_reports;

-- Allow anyone to insert reports (since there's no auth in this app)
CREATE POLICY "Allow inserts to dict_import_reports"
ON public.dict_import_reports
FOR INSERT
TO public
WITH CHECK (true);

-- Allow anyone to read reports
CREATE POLICY "Allow read access to dict_import_reports"
ON public.dict_import_reports
FOR SELECT
TO public
USING (true);