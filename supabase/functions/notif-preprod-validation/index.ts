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

    const startTime = Date.now();
    const checks: any[] = [];
    let passedChecks = 0;
    let failedChecks = 0;

    // Check 1: RESEND_API_KEY exists
    console.log('Check 1: RESEND_API_KEY');
    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    if (!resendApiKey) {
      checks.push({
        name: 'RESEND_API_KEY',
        passed: false,
        details: 'RESEND_API_KEY secret missing - notifications blocked',
        blocking: true
      });
      failedChecks++;
    } else {
      checks.push({
        name: 'RESEND_API_KEY',
        passed: true,
        details: 'RESEND_API_KEY configured'
      });
      passedChecks++;
    }

    // Check 2: RESEND_FROM valid
    console.log('Check 2: RESEND_FROM');
    const resendFrom = Deno.env.get('RESEND_FROM');
    if (!resendFrom || !resendFrom.includes('@')) {
      checks.push({
        name: 'RESEND_FROM',
        passed: false,
        details: 'RESEND_FROM invalid or missing',
        blocking: true
      });
      failedChecks++;
    } else {
      checks.push({
        name: 'RESEND_FROM',
        passed: true,
        details: `RESEND_FROM configured: ${resendFrom}`
      });
      passedChecks++;
    }

    // Check 3: DRY_RUN mode
    console.log('Check 3: DRY_RUN mode');
    const dryRun = Deno.env.get('NOTIF_DRY_RUN');
    checks.push({
      name: 'DRY_RUN Mode',
      passed: true,
      details: `NOTIF_DRY_RUN=${dryRun || 'not set'}`
    });
    passedChecks++;

    // Check 4: Recent notification success rate
    console.log('Check 4: Recent notifications');
    const { data: recentNotifs } = await supabase
      .from('notifications_log')
      .select('statut')
      .order('horodatage_utc', { ascending: false })
      .limit(20);

    if (recentNotifs && recentNotifs.length > 0) {
      const sentCount = recentNotifs.filter(n => n.statut === 'SENT').length;
      const successRate = (sentCount / recentNotifs.length) * 100;

      if (successRate < 80) {
        checks.push({
          name: 'Notification Success Rate',
          passed: false,
          details: `Success rate ${successRate.toFixed(1)}% (${sentCount}/${recentNotifs.length}) - below 80% threshold`
        });
        failedChecks++;
      } else {
        checks.push({
          name: 'Notification Success Rate',
          passed: true,
          details: `Success rate ${successRate.toFixed(1)}% (${sentCount}/${recentNotifs.length})`
        });
        passedChecks++;
      }
    } else {
      checks.push({
        name: 'Notification Success Rate',
        passed: true,
        details: 'No recent notifications to check'
      });
      passedChecks++;
    }

    // Check 5: U1 urgency handling
    console.log('Check 5: U1 urgency handling');
    const { data: u1Cases } = await supabase
      .from('rules_outputs')
      .select('doc_id')
      .eq('urgence_json->>niveau', 'U1')
      .order('created_at_utc', { ascending: false })
      .limit(5);

    if (u1Cases && u1Cases.length > 0) {
      // Check if U1 cases generated notifications
      const { data: u1Notifs } = await supabase
        .from('notifications_log')
        .select('doc_id')
        .in('doc_id', u1Cases.map(c => c.doc_id));

      if (u1Notifs && u1Notifs.length === u1Cases.length) {
        checks.push({
          name: 'U1 Urgency Handling',
          passed: true,
          details: `All ${u1Cases.length} U1 cases have notifications`
        });
        passedChecks++;
      } else {
        checks.push({
          name: 'U1 Urgency Handling',
          passed: false,
          details: `Only ${u1Notifs?.length || 0}/${u1Cases.length} U1 cases have notifications`
        });
        failedChecks++;
      }
    } else {
      checks.push({
        name: 'U1 Urgency Handling',
        passed: true,
        details: 'No recent U1 cases to check'
      });
      passedChecks++;
    }

    // Determine status
    const totalChecks = checks.length;
    const hasBlockingErrors = checks.some(c => c.blocking);
    const status = hasBlockingErrors ? 'FAIL' : (failedChecks === 0 ? 'PASS' : 'WARN');

    // Save report
    await supabase.from('preprod_reports').insert({
      report_type: 'notif',
      status,
      total_checks: totalChecks,
      passed_checks: passedChecks,
      failed_checks: failedChecks,
      details_json: { checks }
    });

    return new Response(
      JSON.stringify({
        status,
        runtime_ms: Date.now() - startTime,
        total_checks: totalChecks,
        passed: passedChecks,
        failed: failedChecks,
        checks
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    );
  } catch (error: any) {
    console.error('Error in notif-preprod-validation:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      }
    );
  }
});
