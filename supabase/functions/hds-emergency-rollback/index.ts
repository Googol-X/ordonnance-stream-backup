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
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Authenticate user
    const authHeader = req.headers.get('authorization');
    if (!authHeader) {
      throw new Error('Missing authorization header');
    }

    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    
    if (authError || !user) {
      throw new Error('Unauthorized');
    }

    // Check admin role
    const { data: roleData } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .eq('role', 'admin')
      .maybeSingle();

    if (!roleData) {
      throw new Error('Admin role required');
    }

    const { reason } = await req.json();

    console.error('🚨 EMERGENCY ROLLBACK INITIATED');
    console.error(`Reason: ${reason || 'Manual trigger'}`);
    console.error(`Triggered by: ${user.email}`);

    const rollbackSteps = [];
    const startTime = new Date();

    // Step 1: Revert to PREPROD
    console.log('⏮️ Step 1: Reverting to PREPROD...');
    
    const revertConfig = [
      { config_key: 'ENVIRONMENT', config_value: 'PREPROD' },
      { config_key: 'HDS_LOCKED', config_value: 'false' },
      { config_key: 'NOTIF_DRY_RUN', config_value: 'true' },
      { config_key: 'AUDIT_MODE', config_value: 'preprod' }
    ];

    for (const config of revertConfig) {
      const { error: updateError } = await supabase
        .from('system_config')
        .upsert({
          config_key: config.config_key,
          config_value: config.config_value,
          updated_at: new Date().toISOString()
        }, { onConflict: 'config_key' });

      if (updateError) {
        console.error(`Failed to update ${config.config_key}:`, updateError);
      } else {
        rollbackSteps.push(`Reverted ${config.config_key} to ${config.config_value}`);
      }
    }

    // Step 2: Create CRITICAL alert
    console.log('🚨 Step 2: Creating critical alert...');
    
    await supabase.from('production_alerts').insert({
      alert_type: 'EMERGENCY_ROLLBACK',
      severity: 'CRITICAL',
      status: 'ACTIVE',
      message: `Emergency rollback to PREPROD triggered by ${user.email}`,
      metadata_json: {
        reason: reason || 'Manual trigger',
        triggered_by: user.email,
        timestamp: new Date().toISOString()
      }
    });

    rollbackSteps.push('Critical alert created');

    // Step 3: Log the incident
    console.log('📝 Step 3: Logging incident...');
    
    await supabase.from('incidents').insert({
      title: 'Emergency Production Rollback',
      description: `Production was rolled back to PREPROD. Reason: ${reason || 'Manual trigger'}`,
      incident_type: 'ROLLBACK',
      severity: 'CRITICAL',
      status: 'ACTIVE',
      detected_at_utc: new Date().toISOString(),
      metrics_json: {
        triggered_by: user.email,
        rollback_steps: rollbackSteps
      }
    });

    rollbackSteps.push('Incident logged');

    // Step 4: Create audit log
    await supabase.from('audit_logs').insert({
      actor_user_id: user.id,
      event: 'emergency_rollback',
      action: 'production_rollback',
      success: true,
      details_json: {
        reason: reason || 'Manual trigger',
        duration_ms: new Date().getTime() - startTime.getTime(),
        steps: rollbackSteps
      }
    });

    // Step 5: Log pipeline event
    await supabase.from('pipeline_events').insert({
      doc_id: 'SYSTEM',
      step: 'emergency_rollback',
      status: 'SUCCESS',
      payload_json: {
        triggered_by: user.email,
        reason: reason || 'Manual trigger',
        timestamp: new Date().toISOString()
      }
    });

    rollbackSteps.push('Audit trail created');

    const totalDuration = new Date().getTime() - startTime.getTime();

    console.log('✅ Emergency rollback completed successfully');
    console.log(`Total duration: ${totalDuration}ms`);
    console.log(`Steps completed: ${rollbackSteps.length}`);

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Emergency rollback completed successfully',
        summary: {
          environment: 'PREPROD',
          triggered_by: user.email,
          reason: reason || 'Manual trigger',
          duration_ms: totalDuration,
          steps_completed: rollbackSteps.length
        },
        steps: rollbackSteps,
        timestamp: new Date().toISOString()
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    );

  } catch (error: any) {
    console.error('❌ Emergency rollback failed:', error);

    return new Response(
      JSON.stringify({
        success: false,
        error: error.message,
        message: 'Emergency rollback failed - manual intervention required',
        timestamp: new Date().toISOString()
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500
      }
    );
  }
});
