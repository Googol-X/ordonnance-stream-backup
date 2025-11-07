import { corsHeaders } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const pepper = Deno.env.get('PII_PEPPER');
    
    const result = {
      secret_exists: !!pepper,
      secret_length: pepper ? pepper.length : 0,
      secret_type: typeof pepper,
      env_check: Deno.env.get('ENVIRONMENT') || 'unknown',
      timestamp: new Date().toISOString(),
    };

    console.log('PII_PEPPER check:', JSON.stringify(result, null, 2));

    return new Response(
      JSON.stringify({
        success: true,
        data: result,
        message: pepper 
          ? `Secret PII_PEPPER est accessible (${pepper.length} caractères)` 
          : 'Secret PII_PEPPER n\'est PAS accessible'
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    );
  } catch (error: any) {
    console.error('Error checking PII_PEPPER:', error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message,
        stack: error.stack
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500
      }
    );
  }
});
