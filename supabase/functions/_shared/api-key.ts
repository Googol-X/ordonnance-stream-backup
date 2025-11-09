/**
 * Validates internal API key for cron jobs and admin endpoints.
 * Throws 401 if key is missing or invalid.
 * 
 * Usage in edge functions:
 * await requireInternalKey(req);
 */
export async function requireInternalKey(req: Request) {
  const apiKey = req.headers.get('x-api-key');
  const expectedKey = Deno.env.get('INTERNAL_API_KEY');

  if (!expectedKey) {
    console.error('INTERNAL_API_KEY not configured');
    throw new Response(
      JSON.stringify({ error: 'Server configuration error' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }

  if (!apiKey || apiKey !== expectedKey) {
    console.warn('Invalid or missing x-api-key header');
    throw new Response(
      JSON.stringify({ error: 'Unauthorized - Invalid API key' }),
      { status: 401, headers: { 'Content-Type': 'application/json' } }
    );
  }
}

/**
 * Strict CORS headers for internal/cron endpoints.
 * Only allows requests from same origin.
 */
export const strictCorsHeaders = {
  'Access-Control-Allow-Origin': Deno.env.get('SUPABASE_URL') ?? '',
  'Access-Control-Allow-Headers': 'x-api-key, content-type',
  'Access-Control-Allow-Methods': 'POST',
};
