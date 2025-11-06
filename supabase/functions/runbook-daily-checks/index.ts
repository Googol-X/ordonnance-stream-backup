import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    console.log('Starting daily runbook checks...');

    const checks = [];
    const alerts = [];
    const recommendations = [];
    let overallStatus = 'PASS';

    // Check 1: avg_confidence_global (objective >0.85)
    const { data: avgConfidence } = await supabase
      .from('ingestions')
      .select('confidence_global')
      .gte('created_at_utc', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
      .not('confidence_global', 'is', null);

    const avgConf = (avgConfidence?.reduce((sum, i) => sum + (i.confidence_global || 0), 0) || 0) / (avgConfidence?.length || 1);
    const confCheck = {
      name: 'avg_confidence_global',
      objective: '>0.85',
      result: avgConf,
      status: avgConf >= 0.85 ? 'PASS' : 'FAIL'
    };
    checks.push(confCheck);
    if (avgConf < 0.85) {
      alerts.push({ severity: 'WARNING', message: `Confidence moyenne ${avgConf.toFixed(3)} < 0.85` });
      recommendations.push('Vérifier qualité images upload');
      overallStatus = 'WARNING';
    }

    // Check 2: OCR errors (objective <3%)
    const { data: ocrStats } = await supabase
      .from('ingestions')
      .select('status')
      .gte('created_at_utc', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());

    const ocrErrorRate = (ocrStats?.filter(i => i.status === 'FAILED').length || 0) / (ocrStats?.length || 1);
    const ocrCheck = {
      name: 'ocr_error_rate',
      objective: '<3%',
      result: `${(ocrErrorRate * 100).toFixed(2)}%`,
      status: ocrErrorRate < 0.03 ? 'PASS' : 'FAIL'
    };
    checks.push(ocrCheck);
    if (ocrErrorRate >= 0.03) {
      alerts.push({ severity: 'CRITICAL', message: `Taux erreur OCR ${(ocrErrorRate * 100).toFixed(2)}% >= 3%` });
      recommendations.push('Vérifier status OCR vendor');
      overallStatus = 'FAIL';
    }

    // Check 3: parsing_empty (objective <5%)
    const { data: parsedTests } = await supabase
      .from('parsed_tests')
      .select('stats_json')
      .gte('created_at_utc', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());

    const emptyCount = parsedTests?.filter(p => 
      (p.stats_json as any)?.nb_tests_valides === 0
    ).length || 0;
    const emptyRate = emptyCount / (parsedTests?.length || 1);
    const parsingCheck = {
      name: 'parsing_empty_rate',
      objective: '<5%',
      result: `${(emptyRate * 100).toFixed(2)}%`,
      status: emptyRate < 0.05 ? 'PASS' : 'FAIL'
    };
    checks.push(parsingCheck);
    if (emptyRate >= 0.05) {
      alerts.push({ severity: 'WARNING', message: `Taux parsing vide ${(emptyRate * 100).toFixed(2)}% >= 5%` });
      recommendations.push('Vérifier dictionnaire tests et parsing');
      if (overallStatus === 'PASS') overallStatus = 'WARNING';
    }

    // Check 4: notifications_failed (objective <3%)
    const { data: notifs } = await supabase
      .from('notifications_log')
      .select('statut')
      .gte('horodatage_utc', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());

    const notifFailRate = (notifs?.filter(n => n.statut === 'FAILED').length || 0) / (notifs?.length || 1);
    const notifCheck = {
      name: 'notifications_failed_rate',
      objective: '<3%',
      result: `${(notifFailRate * 100).toFixed(2)}%`,
      status: notifFailRate < 0.03 ? 'PASS' : 'FAIL'
    };
    checks.push(notifCheck);
    if (notifFailRate >= 0.03) {
      alerts.push({ severity: 'CRITICAL', message: `Taux échec notifications ${(notifFailRate * 100).toFixed(2)}% >= 3%` });
      recommendations.push('Vérifier Resend API status');
      overallStatus = 'FAIL';
    }

    // Check 5: pipeline latency p95 (objective <10s)
    const { data: pipelineEvents } = await supabase
      .from('pipeline_events')
      .select('runtime_ms')
      .eq('step', 'pipeline_complete')
      .gte('created_at_utc', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
      .not('runtime_ms', 'is', null)
      .order('runtime_ms', { ascending: true });

    const p95Index = Math.floor((pipelineEvents?.length || 0) * 0.95);
    const p95Latency = pipelineEvents?.[p95Index]?.runtime_ms || 0;
    const latencyCheck = {
      name: 'pipeline_latency_p95',
      objective: '<10000ms',
      result: `${p95Latency}ms`,
      status: p95Latency < 10000 ? 'PASS' : 'FAIL'
    };
    checks.push(latencyCheck);
    if (p95Latency >= 10000) {
      alerts.push({ severity: 'WARNING', message: `Latence pipeline p95 ${p95Latency}ms >= 10s` });
      recommendations.push('Optimiser pipeline ou augmenter ressources');
      if (overallStatus === 'PASS') overallStatus = 'WARNING';
    }

    // Check 6: critical alerts
    const { data: activeAlerts } = await supabase
      .from('production_alerts')
      .select('*')
      .eq('status', 'ACTIVE')
      .eq('severity', 'CRITICAL');

    const alertsCheck = {
      name: 'critical_alerts',
      objective: '0',
      result: activeAlerts?.length || 0,
      status: (activeAlerts?.length || 0) === 0 ? 'PASS' : 'FAIL'
    };
    checks.push(alertsCheck);
    if ((activeAlerts?.length || 0) > 0) {
      alerts.push({ severity: 'CRITICAL', message: `${activeAlerts?.length} alertes critiques actives` });
      recommendations.push('Traiter les alertes critiques immédiatement');
      overallStatus = 'FAIL';
    }

    // Check 7: RGPD purges integrity
    const { data: pipelineLogs } = await supabase
      .from('pipeline_events')
      .select('*')
      .eq('step', 'purge_completed')
      .gte('created_at_utc', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());

    const purgeCheck = {
      name: 'rgpd_purges_completed',
      objective: '>0',
      result: pipelineLogs?.length || 0,
      status: (pipelineLogs?.length || 0) > 0 ? 'PASS' : 'WARNING'
    };
    checks.push(purgeCheck);
    if ((pipelineLogs?.length || 0) === 0) {
      alerts.push({ severity: 'INFO', message: 'Aucune purge RGPD détectée dans les 24h' });
      if (overallStatus === 'PASS') overallStatus = 'WARNING';
    }

    // Store report
    const { data: report, error: reportError } = await supabase
      .from('runbook_reports')
      .insert({
        report_type: 'DAILY',
        status: overallStatus,
        checks_performed: checks,
        results_json: {
          avg_confidence: avgConf,
          ocr_error_rate: ocrErrorRate,
          parsing_empty_rate: emptyRate,
          notifications_failed_rate: notifFailRate,
          pipeline_p95_ms: p95Latency,
          critical_alerts_count: activeAlerts?.length || 0,
          purges_count: pipelineLogs?.length || 0
        },
        alerts_json: alerts,
        recommendations_json: recommendations
      })
      .select()
      .single();

    if (reportError) throw reportError;

    console.log('Daily checks completed:', overallStatus);

    return new Response(
      JSON.stringify({
        success: true,
        report_id: report.report_id,
        status: overallStatus,
        checks,
        alerts,
        recommendations,
        timestamp: new Date().toISOString()
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error in daily checks:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
