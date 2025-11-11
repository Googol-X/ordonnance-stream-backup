import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface RestoreStep {
  step: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  message: string;
  details?: any;
  timestamp: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const startTime = Date.now();
  const steps: RestoreStep[] = [];

  try {
    const authHeader = req.headers.get('authorization');
    if (!authHeader) {
      throw new Error('Missing authorization header');
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);

    if (authError || !user) {
      throw new Error('Unauthorized');
    }

    const { data: roleData } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .single();

    if (roleData?.role !== 'admin') {
      throw new Error('Admin role required');
    }

    console.log('🔄 Starting HDS compliance restoration...');

    // Step 1: Check for rollback alerts
    steps.push({
      step: 'check_alerts',
      status: 'running',
      message: 'Checking for rollback alerts...',
      timestamp: new Date().toISOString()
    });

    const { data: alerts, error: alertsError } = await supabase
      .from('system_alerts')
      .select('*')
      .in('alert_type', ['HDS_ROLLBACK', 'HDS_REPORT_FAILURE'])
      .eq('resolved', false);

    if (alertsError) throw alertsError;

    steps[steps.length - 1] = {
      ...steps[steps.length - 1],
      status: 'completed',
      message: `Found ${alerts?.length || 0} rollback alerts`,
      details: { alert_count: alerts?.length || 0 }
    };

    // Step 2: Verify environment variables
    steps.push({
      step: 'verify_env',
      status: 'running',
      message: 'Verifying environment variables...',
      timestamp: new Date().toISOString()
    });

    const internalApiKey = Deno.env.get('INTERNAL_API_KEY');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    
    if (!internalApiKey || !serviceRoleKey) {
      throw new Error('Missing required environment variables');
    }

    steps[steps.length - 1] = {
      ...steps[steps.length - 1],
      status: 'completed',
      message: 'Environment variables verified',
      details: { has_internal_key: !!internalApiKey, has_service_key: !!serviceRoleKey }
    };

    // Step 3: Reset system configuration
    steps.push({
      step: 'reset_config',
      status: 'running',
      message: 'Resetting system configuration...',
      timestamp: new Date().toISOString()
    });

    const { error: updateError } = await supabase
      .from('system_config')
      .update({
        environment: 'PREPROD',
        hds_compliant_production: false,
        hds_locked: false,
        updated_at_utc: new Date().toISOString()
      })
      .eq('id', 1);

    if (updateError) throw updateError;

    steps[steps.length - 1] = {
      ...steps[steps.length - 1],
      status: 'completed',
      message: 'System reset to PREPROD state'
    };

    // Step 4: Generate new HDS report
    steps.push({
      step: 'generate_report',
      status: 'running',
      message: 'Generating new HDS compliance report...',
      timestamp: new Date().toISOString()
    });

    const reportResponse = await supabase.functions.invoke('generate-hds-go-live-report', {
      body: { 
        archive: true,
        auto_validate: false,
        restore_mode: true
      }
    });

    if (reportResponse.error) {
      throw new Error(`Report generation failed: ${reportResponse.error.message}`);
    }

    const reportData = reportResponse.data;
    const hdsScore = reportData.summary?.hds_compliance_score || 0;

    steps[steps.length - 1] = {
      ...steps[steps.length - 1],
      status: 'completed',
      message: `HDS report generated (Score: ${hdsScore})`,
      details: { score: hdsScore, certified: reportData.certified }
    };

    // Step 5: Cleanup old alerts
    steps.push({
      step: 'cleanup_alerts',
      status: 'running',
      message: 'Cleaning up rollback alerts...',
      timestamp: new Date().toISOString()
    });

    if (alerts && alerts.length > 0) {
      const alertIds = alerts.map(a => a.id);
      const { error: resolveError } = await supabase
        .from('system_alerts')
        .update({ 
          resolved: true, 
          resolved_at_utc: new Date().toISOString(),
          metadata_json: { resolved_by: 'hds-restore-compliance', reason: 'Automatic restoration' }
        })
        .in('id', alertIds);

      if (resolveError) throw resolveError;
    }

    steps[steps.length - 1] = {
      ...steps[steps.length - 1],
      status: 'completed',
      message: `Resolved ${alerts?.length || 0} alerts`
    };

    // Step 6: Create success alert
    steps.push({
      step: 'create_success_alert',
      status: 'running',
      message: 'Creating restoration success alert...',
      timestamp: new Date().toISOString()
    });

    const { error: alertError } = await supabase
      .from('system_alerts')
      .insert({
        alert_type: 'HDS_RESTORE_SUCCESS',
        severity: 'info',
        message: 'Production HDS restaurée avec succès',
        metadata_json: {
          restored_at: new Date().toISOString(),
          hds_score: hdsScore,
          alerts_resolved: alerts?.length || 0
        },
        resolved: false
      });

    if (alertError) throw alertError;

    steps[steps.length - 1] = {
      ...steps[steps.length - 1],
      status: 'completed',
      message: 'Success alert created'
    };

    // Step 7: Log audit trail
    await supabase.from('audit_logs').insert({
      actor_user_id: user.id,
      event: 'HDS_RESTORE_RUN',
      action: 'restore_compliance',
      function_name: 'hds-restore-compliance',
      success: true,
      duration_ms: Date.now() - startTime,
      details_json: {
        steps_completed: steps.length,
        alerts_resolved: alerts?.length || 0,
        hds_score: hdsScore
      }
    });

    const duration = Date.now() - startTime;

    console.log(`✅ HDS restoration completed in ${duration}ms`);

    return new Response(
      JSON.stringify({
        success: true,
        message: 'HDS compliance restored successfully',
        summary: {
          duration_ms: duration,
          alerts_resolved: alerts?.length || 0,
          hds_score: hdsScore,
          steps_completed: steps.filter(s => s.status === 'completed').length,
          total_steps: steps.length
        },
        steps,
        next_steps: [
          'Verify HDS score on /hds-monitoring',
          'Launch E2E tests if needed',
          'Activate production when ready'
        ]
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: any) {
    console.error('❌ Restoration failed:', error);

    return new Response(
      JSON.stringify({
        success: false,
        error: error.message,
        steps
      }),
      { 
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});
