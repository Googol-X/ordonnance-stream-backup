-- Create RPC function to check RLS status across all tables
-- This function is used by hds-go-live-orchestrator to validate that RLS is enabled
CREATE OR REPLACE FUNCTION public.check_rls_status()
RETURNS TABLE (
  schemaname text,
  tablename text,
  rls_enabled boolean,
  rls_forced boolean,
  policies_count bigint
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT 
    nsp.nspname::text as schemaname,
    cls.relname::text as tablename,
    cls.relrowsecurity as rls_enabled,
    cls.relforcerowsecurity as rls_forced,
    (
      SELECT COUNT(*)
      FROM pg_policies
      WHERE schemaname = nsp.nspname
      AND tablename = cls.relname
    ) as policies_count
  FROM pg_class cls
  JOIN pg_namespace nsp ON cls.relnamespace = nsp.oid
  WHERE nsp.nspname = 'public'
  AND cls.relkind = 'r'
  ORDER BY cls.relname;
$$;

-- Grant execute to authenticated users (needed for admin users calling go-live)
GRANT EXECUTE ON FUNCTION public.check_rls_status() TO authenticated;

-- Add comment for documentation
COMMENT ON FUNCTION public.check_rls_status() IS 'Returns RLS status for all tables in public schema. Used by HDS Go Live validation to ensure all tables have proper Row Level Security enabled.';