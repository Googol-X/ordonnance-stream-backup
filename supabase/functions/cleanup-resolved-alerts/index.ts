import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';
import { corsHeaders } from '../_shared/cors.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

interface CleanupReport {
  timestamp: string;
  u1_alerts_resolved: number;
  old_alerts_archived: number;
  old_alerts_deleted: number;
  total_active_alerts_remaining: number;
  critical_alerts_remaining: number;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  try {
    const { auto_resolve_u1 = true, delete_old_resolved = true } = await req.json().catch(() => ({}));
    
    console.log('🧹 Cleanup Resolved Alerts - Starting');

    const report: CleanupReport = {
      timestamp: new Date().toISOString(),
      u1_alerts_resolved: 0,
      old_alerts_archived: 0,
      old_alerts_deleted: 0,
      total_active_alerts_remaining: 0,
      critical_alerts_remaining: 0
    };

    // 1. Auto-resolve U1 urgency alerts older than 24h
    if (auto_resolve_u1) {
      const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

      const { data: u1Alerts, error: u1Error } = await supabase
        .from('system_alerts')
        .select('id, alert_type, details_json')
        .eq('resolved', false)
        .eq('alert_type', 'critical_urgency')
        .lt('created_at_utc', cutoff24h);

      if (u1Error) {
        console.error('❌ Error fetching U1 alerts:', u1Error);
      } else if (u1Alerts && u1Alerts.length > 0) {
        // Filter only U1 urgencies
        const u1AlertIds = u1Alerts
          .filter(alert => alert.details_json?.urgence_niveau === 'U1')
          .map(alert => alert.id);

        if (u1AlertIds.length > 0) {
          const { error: resolveError } = await supabase
            .from('system_alerts')
            .update({
              resolved: true,
              resolved_at_utc: new Date().toISOString(),
              metadata_json: {
                auto_resolved: true,
                auto_resolve_reason: 'U1 urgency alert older than 24 hours',
                resolved_by_function: 'cleanup-resolved-alerts'
              }
            })
            .in('id', u1AlertIds);

          if (resolveError) {
            console.error('❌ Error resolving U1 alerts:', resolveError);
          } else {
            report.u1_alerts_resolved = u1AlertIds.length;
            console.log(`✅ Auto-resolved ${u1AlertIds.length} U1 alerts`);
          }
        }
      }
    }

    // 2. Archive resolved alerts older than 7 days
    const cutoff7days = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const { data: oldResolved, error: oldError } = await supabase
      .from('system_alerts')
      .select('id')
      .eq('resolved', true)
      .lt('resolved_at_utc', cutoff7days);

    if (oldError) {
      console.error('❌ Error fetching old resolved alerts:', oldError);
    } else if (oldResolved && oldResolved.length > 0) {
      report.old_alerts_archived = oldResolved.length;

      // Mark as archived (add metadata flag)
      const { error: archiveError } = await supabase
        .from('system_alerts')
        .update({
          metadata_json: {
            archived: true,
            archived_at: new Date().toISOString(),
            archived_by_function: 'cleanup-resolved-alerts'
          }
        })
        .in('id', oldResolved.map(a => a.id));

      if (archiveError) {
        console.error('❌ Error archiving alerts:', archiveError);
      } else {
        console.log(`📦 Archived ${oldResolved.length} old resolved alerts`);
      }

      // 3. Delete archived alerts older than 30 days (optional)
      if (delete_old_resolved) {
        const cutoff30days = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

        const { error: deleteError, count } = await supabase
          .from('system_alerts')
          .delete({ count: 'exact' })
          .eq('resolved', true)
          .lt('resolved_at_utc', cutoff30days);

        if (deleteError) {
          console.error('❌ Error deleting old alerts:', deleteError);
        } else {
          report.old_alerts_deleted = count || 0;
          console.log(`🗑️ Deleted ${count} alerts older than 30 days`);
        }
      }
    }

    // 4. Count remaining active alerts
    const { count: activeCount, error: activeError } = await supabase
      .from('system_alerts')
      .select('*', { count: 'exact', head: true })
      .eq('resolved', false);

    if (!activeError) {
      report.total_active_alerts_remaining = activeCount || 0;
    }

    const { count: criticalCount, error: criticalError } = await supabase
      .from('system_alerts')
      .select('*', { count: 'exact', head: true })
      .eq('resolved', false)
      .eq('severity', 'critical');

    if (!criticalError) {
      report.critical_alerts_remaining = criticalCount || 0;
    }

    // 5. Log cleanup action
    await supabase.from('audit_logs').insert({
      event: 'cleanup_resolved_alerts',
      action: 'cleanup',
      function_name: 'cleanup-resolved-alerts',
      success: true,
      details_json: {
        u1_alerts_resolved: report.u1_alerts_resolved,
        old_alerts_archived: report.old_alerts_archived,
        old_alerts_deleted: report.old_alerts_deleted,
        remaining_active: report.total_active_alerts_remaining,
        remaining_critical: report.critical_alerts_remaining
      },
      metadata_json: {
        timestamp: report.timestamp,
        auto_resolve_u1,
        delete_old_resolved
      }
    });

    console.log('✅ Cleanup complete:', report);

    return new Response(
      JSON.stringify({
        success: true,
        report,
        message: `Cleanup complete: ${report.u1_alerts_resolved} U1 resolved, ${report.old_alerts_archived} archived, ${report.critical_alerts_remaining} critical remaining`
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    );

  } catch (error: any) {
    console.error('❌ Cleanup Resolved Alerts Error:', error);

    return new Response(
      JSON.stringify({ 
        success: false, 
        error: 'Cleanup operation failed',
        support_code: `CLN-${Date.now().toString(36).toUpperCase()}`
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500
      }
    );
  }
});
