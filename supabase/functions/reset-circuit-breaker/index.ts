import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key',
};

interface ResetRequest {
  breaker_name: string;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const { breaker_name }: ResetRequest = await req.json();

    console.log(`🔄 Resetting circuit breaker: ${breaker_name}`);

    // Reset circuit breaker to CLOSED state
    const { data: resetData, error: resetError } = await supabase
      .from('circuit_breaker_state')
      .update({
        status: 'CLOSED',
        failure_count: 0,
        last_success_at: new Date().toISOString(),
        last_failure_at: null,
        metadata_json: {
          reset_at: new Date().toISOString(),
          reset_reason: 'Manual reset via reset-circuit-breaker function'
        }
      })
      .eq('breaker_name', breaker_name)
      .select()
      .single();

    if (resetError) {
      throw new Error(`Failed to reset circuit breaker: ${resetError.message}`);
    }

    // Resolve PARSING_DEGRADED alerts
    const { data: resolvedAlerts, error: resolveError } = await supabase
      .from('production_alerts')
      .update({
        status: 'RESOLVED',
        resolved_at: new Date().toISOString(),
        metadata_json: {
          resolved_by: 'reset-circuit-breaker',
          resolution_reason: `Circuit breaker ${breaker_name} reset to CLOSED`
        }
      })
      .eq('alert_type', 'PARSING_DEGRADED')
      .eq('status', 'ACTIVE')
      .select();

    if (resolveError) {
      console.error('Error resolving PARSING_DEGRADED alerts:', resolveError);
    } else {
      console.log(`✅ Resolved ${resolvedAlerts?.length || 0} PARSING_DEGRADED alerts`);
    }

    // Log audit trail
    await supabase.from('audit_logs').insert({
      actor_user_id: null,
      event: 'circuit_breaker_reset',
      action: 'reset',
      function_name: 'reset-circuit-breaker',
      success: true,
      details_json: {
        breaker_name,
        previous_status: 'OPEN',
        new_status: 'CLOSED',
        alerts_resolved: resolvedAlerts?.length || 0
      }
    });

    return new Response(
      JSON.stringify({
        success: true,
        message: `Circuit breaker ${breaker_name} reset successfully`,
        breaker: resetData,
        alerts_resolved: resolvedAlerts?.length || 0
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (err: any) {
    console.error('❌ Error in reset-circuit-breaker:', err);
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: err.message 
      }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});
