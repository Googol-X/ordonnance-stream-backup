/**
 * @deprecated Use corsHeaders from _shared/security.ts with origin validation instead
 * 
 * This file is kept for backward compatibility but should not be used in new code.
 * Legacy wildcard CORS allows any origin, which increases attack surface.
 * 
 * Migrate to: import { corsHeaders } from "../_shared/security.ts";
 * Usage: corsHeaders(req.headers.get("origin") ?? "")
 */
export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
