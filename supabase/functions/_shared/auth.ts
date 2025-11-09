import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

/**
 * Validates JWT token from Authorization header and returns authenticated user.
 * Throws 401 if token is missing, invalid, or user not found.
 * 
 * Usage in edge functions:
 * const user = await requireAuth(req);
 */
export async function requireAuth(req: Request) {
  const authHeader = req.headers.get('authorization');
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Response(
      JSON.stringify({ error: 'Missing or invalid Authorization header' }),
      { status: 401, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const token = authHeader.replace('Bearer ', '');
  
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    {
      global: {
        headers: { Authorization: `Bearer ${token}` }
      }
    }
  );

  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    throw new Response(
      JSON.stringify({ error: 'Unauthorized - Invalid or expired token' }),
      { status: 401, headers: { 'Content-Type': 'application/json' } }
    );
  }

  return { user, supabase };
}

/**
 * Validates user has required role.
 * Throws 403 if user doesn't have the role.
 * 
 * Usage:
 * const { user, supabase } = await requireAuth(req);
 * await requireRole(supabase, user.id, 'admin');
 */
export async function requireRole(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  role: 'admin' | 'reviewer' | 'operator'
) {
  const { data, error } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', userId)
    .eq('role', role)
    .maybeSingle();

  if (error || !data) {
    throw new Response(
      JSON.stringify({ error: `Forbidden - Requires ${role} role` }),
      { status: 403, headers: { 'Content-Type': 'application/json' } }
    );
  }
}
