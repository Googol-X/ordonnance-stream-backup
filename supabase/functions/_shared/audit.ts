import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

/**
 * Audit logging utility - logs to external endpoint + local table
 */
export async function audit(
  event: string,
  details: Record<string, unknown>,
  userId?: string
) {
  const timestamp = new Date().toISOString();
  
  // Import sanitization from secure-logger
  const { sanitizePII } = await import("./secure-logger.ts");
  
  // Sanitize details to remove PII
  const detailsString = JSON.stringify(details);
  const { text: sanitizedText, redactions } = sanitizePII(detailsString);
  let sanitizedDetails: Record<string, unknown>;
  
  try {
    sanitizedDetails = JSON.parse(sanitizedText);
  } catch {
    // If parsing fails, wrap in object
    sanitizedDetails = { sanitized_content: sanitizedText };
  }
  
  // Add sanitization metadata
  const finalDetails = {
    ...sanitizedDetails,
    _sanitized: true,
    _redactions: redactions,
    _timestamp: timestamp
  };
  
  const payload = {
    ts: timestamp,
    event,
    userId: userId || null,
    details: finalDetails,
  };

  // Log to external audit endpoint (if configured)
  const auditEndpoint = Deno.env.get("AUDIT_ENDPOINT");
  if (auditEndpoint) {
    try {
      await fetch(auditEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-key": Deno.env.get("INTERNAL_API_KEY")!,
        },
        body: JSON.stringify(payload),
      });
    } catch (error) {
      console.error("[AUDIT] Failed to send to external endpoint:", error);
    }
  }

  // Log to local audit_logs table (backup + queryable)
  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    await supabase.from("audit_logs").insert({
      event,
      actor_user_id: userId || null,
      details_json: finalDetails,
      created_at_utc: timestamp,
    });
    
    console.log(`[AUDIT] ${event} logged successfully (${redactions} PII redactions)`);
  } catch (error) {
    console.error("[AUDIT] Failed to write to audit_logs table:", error);
  }
}

/**
 * Audit helper for authentication events
 */
export function auditAuth(
  action: "login" | "logout" | "token_refresh" | "unauthorized",
  userId?: string,
  details?: Record<string, unknown>
) {
  return audit(`auth.${action}`, details || {}, userId);
}

/**
 * Audit helper for data access events
 */
export function auditDataAccess(
  resource: string,
  action: "read" | "write" | "delete",
  userId?: string,
  details?: Record<string, unknown>
) {
  return audit(`data.${resource}.${action}`, details || {}, userId);
}

/**
 * Audit helper for intake events
 */
export function auditIntake(
  source: "email" | "whatsapp" | "scanner",
  action: "received" | "accepted" | "rejected" | "rate_limited",
  details?: Record<string, unknown>
) {
  return audit(`intake.${source}.${action}`, details || {});
}
