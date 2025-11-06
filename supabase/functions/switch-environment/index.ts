import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { target_environment, force } = await req.json();

    if (!target_environment || !['PREPROD', 'PRODUCTION'].includes(target_environment)) {
      throw new Error('Invalid target_environment. Must be PREPROD or PRODUCTION');
    }

    console.log(`Switching to ${target_environment} environment...`);

    // Get current environment
    const { data: currentEnvData } = await supabase
      .from('system_config')
      .select('config_value')
      .eq('config_key', 'ENVIRONMENT')
      .maybeSingle();

    const currentEnv = currentEnvData?.config_value || 'PREPROD';

    if (currentEnv === target_environment && !force) {
      return new Response(
        JSON.stringify({ 
          success: false,
          message: `Already in ${target_environment} environment`
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // If switching to PRODUCTION, verify requirements
    if (target_environment === 'PRODUCTION') {
      // Check preprod validation status
      const { data: latestReport } = await supabase
        .from('preprod_reports')
        .select('status, report_type')
        .eq('report_type', 'summary')
        .order('created_at_utc', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!latestReport || latestReport.status !== 'READY_FOR_GO_ON') {
        throw new Error('Cannot switch to PRODUCTION: Pre-production validation not complete or status not READY_FOR_GO_ON');
      }

      // Check for critical alerts
      const { data: criticalAlerts } = await supabase
        .from('production_alerts')
        .select('alert_id')
        .eq('status', 'ACTIVE')
        .eq('severity', 'CRITICAL')
        .limit(1);

      if (criticalAlerts && criticalAlerts.length > 0) {
        throw new Error('Cannot switch to PRODUCTION: Active critical alerts detected');
      }
    }

    // Update environment configuration
    const updates = [];

    if (target_environment === 'PRODUCTION') {
      updates.push(
        { config_key: 'ENVIRONMENT', config_value: 'PRODUCTION', environment: 'PRODUCTION' },
        { config_key: 'LOG_LEVEL', config_value: 'WARN', environment: 'PRODUCTION' },
        { config_key: 'NOTIF_DRY_RUN', config_value: 'false', environment: 'PRODUCTION' }
      );
    } else {
      updates.push(
        { config_key: 'ENVIRONMENT', config_value: 'PREPROD', environment: 'PREPROD' },
        { config_key: 'LOG_LEVEL', config_value: 'INFO', environment: 'PREPROD' },
        { config_key: 'NOTIF_DRY_RUN', config_value: 'true', environment: 'PREPROD' }
      );
    }

    for (const update of updates) {
      await supabase
        .from('system_config')
        .update({
          config_value: update.config_value,
          environment: update.environment,
          updated_at_utc: new Date().toISOString()
        })
        .eq('config_key', update.config_key);
    }

    // Log environment switch
    await supabase.from('pipeline_events').insert({
      doc_id: 'system',
      step: target_environment === 'PRODUCTION' ? 'environment_switch_prod' : 'environment_rollback_preprod',
      status: 'SUCCESS',
      payload_json: {
        from: currentEnv,
        to: target_environment,
        timestamp: new Date().toISOString()
      }
    });

    // Create info alert
    await supabase.from('production_alerts').insert({
      alert_type: 'ENVIRONMENT_SWITCH',
      severity: 'INFO',
      message: `Environment switched from ${currentEnv} to ${target_environment}`,
      metadata_json: { from: currentEnv, to: target_environment }
    });

    return new Response(
      JSON.stringify({
        success: true,
        message: `Environment switched to ${target_environment}`,
        previous_environment: currentEnv,
        new_environment: target_environment,
        timestamp: new Date().toISOString()
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    );
  } catch (error: any) {
    console.error('Error in switch-environment:', error);
    return new Response(
      JSON.stringify({ 
        success: false,
        error: error.message 
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      }
    );
  }
});
