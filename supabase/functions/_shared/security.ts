import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const INTERNAL_API_KEY = Deno.env.get("INTERNAL_API_KEY")!;
const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map(s => s.trim()).filter(Boolean);

export type AuthContext = { userId: string; role?: string };

/**
 * Generate CORS headers with origin validation
 * Only allows origins from ALLOWED_ORIGINS environment variable
 * Falls back to empty string if origin not allowed
 */
export function corsHeaders(origin?: string) {
  const allowed = origin && ALLOWED_ORIGINS.includes(origin) ? origin : "";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, content-type, x-internal-key",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS"
  };
}

/**
 * Require valid JWT authentication and return user context with role
 * Throws 401 Response if authentication fails
 */
export async function requireAuth(req: Request): Promise<AuthContext> {
  const hdr = req.headers.get("authorization") ?? "";
  const token = hdr.startsWith("Bearer ") ? hdr.slice(7) : "";
  if (!token) throw new Response("Unauthorized", { status: 401 });

  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } }
  });

  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) throw new Response("Unauthorized", { status: 401 });

  // Fetch user role from user_roles table
  const { data: roleData } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  return { userId: user.id, role: roleData?.role };
}

/**
 * Require user to have one of the specified roles
 * Throws 403 Response if user doesn't have required role
 */
export function requireRole(ctx: AuthContext, roles: string[]) {
  if (!ctx.role || !roles.includes(ctx.role)) {
    throw new Response("Forbidden", { status: 403 });
  }
}

/**
 * Require valid internal API key for cron jobs and internal functions
 * Validates x-internal-key header against INTERNAL_API_KEY secret
 * Throws 403 Response if key is missing or invalid
 */
export function requireInternalKey(req: Request) {
  const k = req.headers.get("x-internal-key");
  if (!k || k !== INTERNAL_API_KEY) {
    throw new Response("Forbidden", { status: 403 });
  }
}

/**
 * Handle CORS preflight OPTIONS requests
 * Returns Response with CORS headers if method is OPTIONS, null otherwise
 */
export function preflight(req: Request) {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders(req.headers.get("origin") ?? "*") });
  }
  return null;
}
