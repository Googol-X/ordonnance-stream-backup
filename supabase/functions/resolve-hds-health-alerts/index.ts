import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    console.log('🔍 Resolving HDS_HEALTH_DROP alerts...');

    // Try different possible table structures
    let resolvedCount = 0;
    
    // Attempt 1: production_alerts table
    try {
      const { data: alerts1, error: error1 } = await supabase
        .from('production_alerts')
        .update({
          status: 'RESOLVED',
          resolved_at: new Date().toISOString()
        })
        .eq('alert_type', 'HDS_HEALTH_DROP')
        .eq('status', 'ACTIVE')
        .select();

      if (!error1 && alerts1) {
        resolvedCount += alerts1.length;
        console.log(`✅ Resolved ${alerts1.length} alerts from production_alerts`);
      }
    } catch (e) {
      console.log('⚠️ production_alerts table not accessible');
    }

    // Attempt 2: system_alerts table
    try {
      const { data: alerts2, error: error2 } = await supabase
        .from('system_alerts')
        .update({
          resolved: true,
          metadata_json: {
            resolved_reason: 'Manual resolution via resolve-hds-health-alerts',
            resolved_at: new Date().toISOString()
          }
        })
        .eq('alert_type', 'HDS_HEALTH_DROP')
        .eq('resolved', false)
        .select();

      if (!error2 && alerts2) {
        resolvedCount += alerts2.length;
        console.log(`✅ Resolved ${alerts2.length} alerts from system_alerts`);
      }
    } catch (e) {
      console.log('⚠️ system_alerts table not accessible');
    }

    // Create a new HDS monitoring report to reset the health state
    console.log('📊 Triggering new HDS health check...');
    const internalApiKey = Deno.env.get('INTERNAL_API_KEY');
    
    const { data: monitorData, error: monitorError } = await supabase.functions.invoke('hds-postlive-monitor', {
      body: { force_check: true },
      headers: { 'x-api-key': internalApiKey || '' }
    });

    if (monitorError) {
      console.error('⚠️ Failed to trigger health check:', monitorError);
    } else {
      console.log(`✅ New health check completed - Score: ${monitorData?.report?.score || 'N/A'}`);
    }

    // Log audit trail
    await supabase.from('audit_logs').insert({
      actor_user_id: null,
      event: 'hds_health_alerts_resolved',
      action: 'resolve',
      function_name: 'resolve-hds-health-alerts',
      success: true,
      details_json: {
        alerts_resolved: resolvedCount,
        timestamp: new Date().toISOString(),
        new_health_score: monitorData?.report?.score || null
      }
    });

    return new Response(
      JSON.stringify({
        success: true,
        message: `Resolved ${resolvedCount} HDS_HEALTH_DROP alert(s)`,
        alerts_resolved: resolvedCount,
        new_health_score: monitorData?.report?.score || null,
        health_report: monitorData?.report || null
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (err: any) {
    console.error('❌ Error in resolve-hds-health-alerts:', err);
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
