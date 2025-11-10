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

    console.log('🧹 Starting cleanup of test alerts...');

    // 1. Delete system_alerts for test doc_id (pattern: ORD-*)
    const { data: testSystemAlerts, error: deleteSystemError } = await supabase
      .from('system_alerts')
      .delete()
      .like('metadata_json->>doc_id', 'ORD-%')
      .select();

    if (deleteSystemError) {
      console.error('Error deleting system_alerts:', deleteSystemError);
    } else {
      console.log(`✅ Deleted ${testSystemAlerts?.length || 0} test system_alerts`);
    }

    // 2. Delete old production_alerts (>7 days and unresolved)
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data: oldProdAlerts, error: deleteOldError } = await supabase
      .from('production_alerts')
      .delete()
      .lt('created_at', sevenDaysAgo)
      .neq('status', 'RESOLVED')
      .select();

    if (deleteOldError) {
      console.error('Error deleting old production_alerts:', deleteOldError);
    } else {
      console.log(`✅ Deleted ${oldProdAlerts?.length || 0} old production_alerts`);
    }

    // 3. Resolve HDS_HEALTH_DROP and AUTO_CORRECTION_FAILED alerts (consequences, not causes)
    const { data: consequenceAlerts, error: resolveError } = await supabase
      .from('production_alerts')
      .update({ 
        status: 'RESOLVED',
        resolved_at: new Date().toISOString(),
        metadata_json: {
          auto_resolved: true,
          reason: 'Cleanup: consequence alert resolved after root cause fix'
        }
      })
      .in('alert_type', ['HDS_HEALTH_DROP', 'AUTO_CORRECTION_FAILED'])
      .eq('status', 'ACTIVE')
      .select();

    if (resolveError) {
      console.error('Error resolving consequence alerts:', resolveError);
    } else {
      console.log(`✅ Resolved ${consequenceAlerts?.length || 0} consequence alerts`);
    }

    // 4. Count remaining critical alerts
    const { count: remainingCritical } = await supabase
      .from('production_alerts')
      .select('*', { count: 'exact', head: true })
      .eq('severity', 'CRITICAL')
      .eq('status', 'ACTIVE');

    // Log audit trail
    await supabase.from('audit_logs').insert({
      actor_user_id: null,
      event: 'cleanup_test_alerts',
      action: 'cleanup',
      function_name: 'cleanup-test-alerts',
      success: true,
      details_json: {
        test_system_alerts_deleted: testSystemAlerts?.length || 0,
        old_production_alerts_deleted: oldProdAlerts?.length || 0,
        consequence_alerts_resolved: consequenceAlerts?.length || 0,
        remaining_critical_alerts: remainingCritical || 0
      }
    });

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Test alerts cleaned up successfully',
        stats: {
          test_system_alerts_deleted: testSystemAlerts?.length || 0,
          old_production_alerts_deleted: oldProdAlerts?.length || 0,
          consequence_alerts_resolved: consequenceAlerts?.length || 0,
          remaining_critical_alerts: remainingCritical || 0
        }
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (err: any) {
    console.error('❌ Error in cleanup-test-alerts:', err);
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
