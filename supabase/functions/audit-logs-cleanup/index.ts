import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.80.0';
import { format } from 'https://esm.sh/date-fns@3.6.0';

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
    // Before deletion, export logs to archive bucket for HDS compliance (3-year retention)
    console.log('📦 Exporting old logs to archive before deletion...');
    
    const retentionDays = 90; // HDS: 90 days in live DB
    const archiveDate = new Date();
    archiveDate.setDate(archiveDate.getDate() - retentionDays);
    
    // Fetch logs to be deleted for archiving
    const { data: logsToArchive, error: fetchError } = await supabase
      .from('audit_logs')
      .select('*')
      .lt('created_at_utc', archiveDate.toISOString())
      .order('created_at_utc', { ascending: false })
      .limit(10000); // Process in batches

    if (fetchError) {
      console.error('❌ Error fetching logs for archive:', fetchError);
    } else if (logsToArchive && logsToArchive.length > 0) {
      console.log(`📦 Archiving ${logsToArchive.length} logs...`);
      
      // Convert to CSV format for archiving
      const csvContent = [
        'id,event,actor_user_id,function_name,action,doc_id,success,duration_ms,created_at_utc,ip_address',
        ...logsToArchive.map(log => 
          `${log.id},"${log.event}",${log.actor_user_id || ''},"${log.function_name || ''}","${log.action || ''}","${log.doc_id || ''}",${log.success},${log.duration_ms || ''},${log.created_at_utc},"${log.ip_address || ''}"`
        )
      ].join('\n');
      
      // Upload to storage bucket (audit-archive)
      const archiveFileName = `audit-logs-${format(archiveDate, 'yyyy-MM-dd')}-${Date.now()}.csv`;
      
      // Upload to storage bucket with proper encoding
      const encoder = new TextEncoder();
      const csvBytes = encoder.encode(csvContent);
      
      const { error: uploadError } = await supabase
        .storage
        .from('hds-archive')
        .upload(`audit-logs/${archiveFileName}`, csvBytes, {
          contentType: 'text/csv',
          cacheControl: '31536000', // 1 year cache
          upsert: false
        });

      if (uploadError) {
        console.error('⚠️ Archive upload failed:', uploadError);
        // Log warning but continue with cleanup
        await supabase.from('system_alerts').insert({
          alert_type: 'audit_archive_failed',
          severity: 'warning',
          message: `Failed to archive ${logsToArchive.length} audit logs before deletion`,
          metadata_json: { error: uploadError.message, count: logsToArchive.length },
        });
      } else {
        console.log(`✅ Archived ${logsToArchive.length} logs to ${archiveFileName}`);
      }
    }

    // Now proceed with cleanup via database function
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
