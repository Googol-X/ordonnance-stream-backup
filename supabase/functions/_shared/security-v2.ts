/**
 * ============================================================================
 * HDS-Ready Security Module v2.0
 * ============================================================================
 * Centralized security utilities for edge functions:
 * - JWT authentication with role-based access control
 * - Internal API key validation for service-to-service calls
 * - Origin-validated CORS (ALLOWED_ORIGINS allowlist)
 * - Rate limiting with database-backed counters
 * - Audit logging for all sensitive operations
 * 
 * CRITICAL: All medical data functions MUST use these utilities
 * ============================================================================
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const INTERNAL_API_KEY = Deno.env.get("INTERNAL_API_KEY")!;
const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
  .split(",")
  .map(s => s.trim())
  .filter(Boolean);

export type AppRole = "admin" | "reviewer" | "operator";

export interface AuthContext {
  userId: string;
  role?: AppRole;
  supabase: any; // Supabase client instance
}

export interface AuditContext {
  functionName: string;
  action: string;
  docId?: string;
  userId?: string;
  metadata?: Record<string, any>;
}

/**
 * Generate CORS headers with origin validation
 * Only allows origins from ALLOWED_ORIGINS environment variable
 * Returns empty string if origin not allowed (blocks CORS)
 */
export function corsHeaders(origin?: string): Record<string, string> {
  const allowed = origin && ALLOWED_ORIGINS.length > 0 && ALLOWED_ORIGINS.includes(origin) ? origin : "";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, content-type, x-internal-key",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS"
  };
}

/**
 * Handle CORS preflight OPTIONS requests
 * Returns Response with CORS headers if method is OPTIONS, null otherwise
 */
export function preflight(req: Request): Response | null {
  if (req.method === "OPTIONS") {
    return new Response(null, { 
      headers: corsHeaders(req.headers.get("origin") ?? undefined),
      status: 204
    });
  }
  return null;
}

/**
 * Require valid JWT authentication and return user context with role
 * Throws 401 Response if authentication fails
 * 
 * @param req - HTTP Request object
 * @param allowedRoles - Optional array of allowed roles. If provided, user must have one of these roles
 * @returns AuthContext with userId, role, and authenticated supabase client
 * 
 * Usage:
 * const ctx = await requireAuth(req, ['admin', 'reviewer']);
 */
export async function requireAuth(
  req: Request, 
  allowedRoles?: AppRole[]
): Promise<AuthContext> {
  const startTime = Date.now();
  
  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  
  if (!token) {
    throw new Response(
      JSON.stringify({ error: "Unauthorized: Missing JWT token" }),
      { 
        status: 401,
        headers: { "Content-Type": "application/json" }
      }
    );
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } }
  });

  const { data: { user }, error } = await supabase.auth.getUser();
  
  if (error || !user) {
    throw new Response(
      JSON.stringify({ error: "Unauthorized: Invalid or expired token" }),
      { 
        status: 401,
        headers: { "Content-Type": "application/json" }
      }
    );
  }

  // Fetch user role from user_roles table
  const { data: roleData } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  const userRole = roleData?.role as AppRole | undefined;

  // Check if user has required role
  if (allowedRoles && allowedRoles.length > 0) {
    if (!userRole || !allowedRoles.includes(userRole)) {
      throw new Response(
        JSON.stringify({ 
          error: `Forbidden: Requires one of [${allowedRoles.join(", ")}] roles`,
          userRole: userRole || "none"
        }),
        { 
          status: 403,
          headers: { "Content-Type": "application/json" }
        }
      );
    }
  }

  console.log(`[AUTH] User ${user.id} authenticated (role: ${userRole || "none"}) in ${Date.now() - startTime}ms`);

  return { 
    userId: user.id, 
    role: userRole,
    supabase 
  };
}

/**
 * Require valid internal API key for cron jobs and service-to-service calls
 * Validates x-internal-key header against INTERNAL_API_KEY secret
 * Throws 403 Response if key is missing or invalid
 * 
 * Usage:
 * requireInternalKey(req);
 */
export function requireInternalKey(req: Request): void {
  const providedKey = req.headers.get("x-internal-key");
  
  if (!providedKey || providedKey !== INTERNAL_API_KEY) {
    console.error("[SECURITY] Invalid or missing internal API key");
    throw new Response(
      JSON.stringify({ error: "Forbidden: Invalid internal API key" }),
      { 
        status: 403,
        headers: { "Content-Type": "application/json" }
      }
    );
  }
  
  console.log("[SECURITY] Internal API key validated");
}

/**
 * Check rate limit for a given key
 * Uses database-backed rate_limit_counters table
 * 
 * @param key - Unique rate limit key (e.g., "user:123:scanner", "phone:+33612345678:whatsapp")
 * @param limit - Maximum requests allowed in window
 * @param windowSeconds - Time window in seconds (default: 3600 = 1 hour)
 * @returns true if request allowed, throws 429 Response if rate limit exceeded
 * 
 * Usage:
 * await checkRateLimit(`user:${userId}:scanner`, 20, 3600); // 20 requests/hour
 */
export async function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds: number = 3600
): Promise<void> {
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

  const { data, error } = await supabase.rpc("check_rate_limit", {
    _key: key,
    _limit: limit,
    _window_seconds: windowSeconds
  });

  if (error) {
    console.error("[RATE-LIMIT] Error checking rate limit:", error);
    // Fail open on error to avoid blocking legitimate requests
    return;
  }

  if (data === false) {
    const retryAfter = Math.ceil(windowSeconds / 60); // Convert to minutes
    console.warn(`[RATE-LIMIT] Rate limit exceeded for key: ${key}`);
    throw new Response(
      JSON.stringify({ 
        error: "Rate limit exceeded",
        message: `Trop de requêtes. Réessayez dans ${retryAfter} minutes.`,
        retry_after_seconds: windowSeconds
      }),
      { 
        status: 429,
        headers: { 
          "Content-Type": "application/json",
          "Retry-After": retryAfter.toString()
        }
      }
    );
  }
}

/**
 * Log audit event to audit_logs table
 * Automatically captures user, IP, timestamp, and duration
 * 
 * @param context - Audit context with function_name, action, doc_id, userId, metadata
 * @param req - HTTP Request object for IP/user-agent capture
 * @param startTime - Start timestamp for duration calculation
 * @param success - Whether operation was successful
 * @param errorMessage - Error message if operation failed
 * 
 * Usage:
 * await auditLog({
 *   functionName: "scanner-upload",
 *   action: "upload_prescription",
 *   docId: "ORD-123",
 *   userId: ctx.userId,
 *   metadata: { fileSize: 1024 }
 * }, req, startTime, true);
 */
export async function auditLog(
  context: AuditContext,
  req: Request,
  startTime: number,
  success: boolean = true,
  errorMessage?: string
): Promise<void> {
  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

    // Extract IP from request headers (Deno Deploy provides this)
    const ipAddress = req.headers.get("x-forwarded-for")?.split(",")[0].trim() 
                      || req.headers.get("x-real-ip")
                      || "unknown";
    
    const userAgent = req.headers.get("user-agent") || "unknown";
    const duration = Date.now() - startTime;

    const { error } = await supabase.from("audit_logs").insert({
      function_name: context.functionName,
      action: context.action,
      doc_id: context.docId,
      actor_user_id: context.userId,
      ip_address: ipAddress,
      user_agent: userAgent,
      success,
      error_message: errorMessage,
      metadata_json: context.metadata || {},
      duration_ms: duration
    });

    if (error) {
      console.error("[AUDIT] Failed to log audit event:", error);
    } else {
      console.log(`[AUDIT] ${context.functionName}.${context.action} - ${success ? "SUCCESS" : "FAILED"} (${duration}ms)`);
    }
  } catch (err) {
    // Never throw on audit errors - it shouldn't break the main flow
    console.error("[AUDIT] Exception logging audit event:", err);
  }
}

/**
 * Wrapper for edge function handlers with automatic CORS, error handling, and audit logging
 * Simplifies common patterns: preflight, auth, rate limiting, CORS responses
 * 
 * @param handler - Async function that processes the request
 * @param options - Configuration options
 * 
 * Usage:
 * serve(withSecurity(async (req, ctx) => {
 *   // Your function logic here
 *   return { data: "result" };
 * }, {
 *   requireAuth: ['admin', 'reviewer'],
 *   requireInternalKey: false,
 *   rateLimit: { key: (ctx) => `user:${ctx.userId}:function`, limit: 20, windowSeconds: 3600 },
 *   functionName: "my-function"
 * }));
 */
export interface SecurityOptions {
  requireAuth?: AppRole[] | true; // true = any authenticated user
  requireInternalKey?: boolean;
  rateLimit?: {
    key: string | ((ctx: AuthContext) => string);
    limit: number;
    windowSeconds?: number;
  };
  functionName: string;
  skipCors?: boolean; // Skip CORS for internal service-to-service calls
}

export function withSecurity(
  handler: (req: Request, ctx?: AuthContext) => Promise<any>,
  options: SecurityOptions
) {
  return async (req: Request): Promise<Response> => {
    const startTime = Date.now();
    const origin = req.headers.get("origin") ?? "";
    
    try {
      // Handle preflight
      const pf = preflight(req);
      if (pf) return pf;

      let ctx: AuthContext | undefined;

      // Check internal API key if required
      if (options.requireInternalKey) {
        requireInternalKey(req);
      }

      // Check authentication if required
      if (options.requireAuth) {
        const roles = Array.isArray(options.requireAuth) ? options.requireAuth : undefined;
        ctx = await requireAuth(req, roles);

        // Rate limiting (after auth)
        if (options.rateLimit && ctx) {
          const rateLimitKey = typeof options.rateLimit.key === 'function'
            ? options.rateLimit.key(ctx)
            : options.rateLimit.key;
          
          await checkRateLimit(
            rateLimitKey, 
            options.rateLimit.limit, 
            options.rateLimit.windowSeconds
          );
        }
      }

      // Execute handler
      const result = await handler(req, ctx);

      // Audit successful operation
      if (ctx) {
        await auditLog({
          functionName: options.functionName,
          action: "execute",
          userId: ctx.userId,
          metadata: { method: req.method }
        }, req, startTime, true);
      }

      // Return with CORS headers
      const headers = options.skipCors 
        ? { "Content-Type": "application/json" }
        : { ...corsHeaders(origin), "Content-Type": "application/json" };

      return new Response(
        JSON.stringify(result),
        { headers, status: 200 }
      );

    } catch (error) {
      // Handle Response errors (thrown by security checks)
      if (error instanceof Response) {
        return error;
      }

      // Handle other errors
      console.error(`[${options.functionName}] Error:`, error);
      
      const errorMessage = error instanceof Error ? error.message : "Internal server error";
      
      // Audit failed operation
      try {
        await auditLog({
          functionName: options.functionName,
          action: "execute",
          metadata: { method: req.method, error: errorMessage }
        }, req, startTime, false, errorMessage);
      } catch (auditError) {
        console.error("[AUDIT] Failed to log error:", auditError);
      }

      const headers = options.skipCors 
        ? { "Content-Type": "application/json" }
        : { ...corsHeaders(origin), "Content-Type": "application/json" };

      return new Response(
        JSON.stringify({ 
          error: errorMessage,
          timestamp: new Date().toISOString()
        }),
        { headers, status: 500 }
      );
    }
  };
}

/**
 * Hash email or phone for privacy-preserving logging and rate limiting
 * Uses SHA-256 (no pepper needed for rate limiting keys)
 */
export async function hashIdentifier(identifier: string): Promise<string> {
  const msgBuffer = new TextEncoder().encode(identifier.toLowerCase().trim());
  const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}
