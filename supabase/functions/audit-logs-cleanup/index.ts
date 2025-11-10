import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.80.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const startTime = Date.now();
  console.log('🧹 Starting audit logs cleanup...');

  try {
    // Initialize Supabase client with service role key for admin operations
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Call the database function that handles cleanup
    // This function deletes audit logs older than retention period (default 90 days)
    const { data, error } = await supabase.rpc('cleanup_old_audit_logs');

    if (error) {
      console.error('❌ Error during cleanup:', error);
      
      // Log failure to system_alerts
      await supabase.from('system_alerts').insert({
        alert_type: 'audit_cleanup_failed',
        severity: 'error',
        message: `Audit logs cleanup failed: ${error.message}`,
        metadata_json: {
          error: error.message,
          error_code: error.code,
          duration_ms: Date.now() - startTime,
        },
      });

      return new Response(
        JSON.stringify({ 
          success: false, 
          error: error.message,
          duration_ms: Date.now() - startTime,
        }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    const duration = Date.now() - startTime;
    console.log(`✅ Cleanup completed successfully in ${duration}ms`);

    // Get count of remaining audit logs for reporting
    const { count: remainingLogs, error: countError } = await supabase
      .from('audit_logs')
      .select('*', { count: 'exact', head: true });

    if (countError) {
      console.warn('⚠️ Could not fetch remaining logs count:', countError);
    }

    // Log success to audit_logs
    await supabase.from('audit_logs').insert({
      event: 'audit_cleanup_completed',
      action: 'cleanup',
      function_name: 'audit-logs-cleanup',
      success: true,
      duration_ms: duration,
      details_json: {
        remaining_logs: remainingLogs || 'unknown',
        retention_policy: '90 days (default)',
      },
      metadata_json: {
        executed_by: 'cron_job',
        execution_time: new Date().toISOString(),
      },
    });

    // Log to system_alerts for monitoring
    await supabase.from('system_alerts').insert({
      alert_type: 'audit_cleanup_success',
      severity: 'info',
      message: `Audit logs cleanup completed successfully. ${remainingLogs || 'Unknown'} logs remaining.`,
      metadata_json: {
        duration_ms: duration,
        remaining_logs: remainingLogs,
        retention_policy: '90 days',
      },
    });

    return new Response(
      JSON.stringify({ 
        success: true, 
        duration_ms: duration,
        remaining_logs: remainingLogs,
        message: 'Audit logs cleanup completed successfully',
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );

  } catch (error) {
    console.error('💥 Unexpected error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: errorMessage,
        duration_ms: Date.now() - startTime,
      }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});
