-- ============================================================================
-- RBAC System: user_roles table with app_role enum
-- ============================================================================

-- 1. Add new role values to existing app_role enum
DO $$ 
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid 
                 WHERE t.typname = 'app_role' AND e.enumlabel = 'practitioner') THEN
    ALTER TYPE public.app_role ADD VALUE 'practitioner';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid 
                 WHERE t.typname = 'app_role' AND e.enumlabel = 'viewer') THEN
    ALTER TYPE public.app_role ADD VALUE 'viewer';
  END IF;
END $$;

-- 2. Create user_roles table (the missing piece!)
CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id),
  metadata JSONB DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_user_roles_role ON public.user_roles(role);

COMMENT ON TABLE public.user_roles IS 'User role assignments for RBAC system. Each user has exactly one role.';

-- 3. Enable RLS
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- 4. RLS Policies for user_roles
DROP POLICY IF EXISTS "Users can view own roles" ON public.user_roles;
CREATE POLICY "Users can view own roles"
ON public.user_roles FOR SELECT
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Admins can manage all roles" ON public.user_roles;
CREATE POLICY "Admins can manage all roles"
ON public.user_roles FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles 
    WHERE user_id = auth.uid() AND role = 'admin'
  )
);

-- 5. Create current_role helper function
CREATE OR REPLACE FUNCTION public.current_role()
RETURNS public.app_role
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role 
  FROM public.user_roles 
  WHERE user_id = auth.uid()
$$;

GRANT EXECUTE ON FUNCTION public.current_role() TO authenticated;

-- 6. Create role management functions
CREATE OR REPLACE FUNCTION public.grant_role(
  target_user_id UUID,
  target_role public.app_role,
  grant_reason TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only admins can grant roles
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin') THEN
    RAISE EXCEPTION 'Only admins can grant roles';
  END IF;
  
  -- Insert or update role
  INSERT INTO public.user_roles (user_id, role, created_by, metadata)
  VALUES (
    target_user_id, 
    target_role, 
    auth.uid(),
    jsonb_build_object('reason', grant_reason, 'granted_at', NOW())
  )
  ON CONFLICT (user_id) 
  DO UPDATE SET 
    role = EXCLUDED.role,
    created_by = EXCLUDED.created_by,
    metadata = public.user_roles.metadata || EXCLUDED.metadata;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_role(target_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only admins can revoke roles
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin') THEN
    RAISE EXCEPTION 'Only admins can revoke roles';
  END IF;
  
  DELETE FROM public.user_roles WHERE user_id = target_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.grant_role(UUID, public.app_role, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_role(UUID) TO authenticated;

COMMENT ON FUNCTION public.grant_role IS 'Admin-only function to assign a role to a user';
COMMENT ON FUNCTION public.revoke_role IS 'Admin-only function to remove a user role';
COMMENT ON FUNCTION public.current_role IS 'Returns the role of the currently authenticated user';