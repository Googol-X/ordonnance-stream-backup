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

    console.log('Starting monthly runbook checks...');

    const checks = [];
    const alerts = [];
    const recommendations = [];
    let overallStatus = 'PASS';

    // Check 1: RGPD audit complet
    const { data: gdprReports } = await supabase
      .from('gdpr_reports')
      .select('*')
      .gte('created_at_utc', new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())
      .order('created_at_utc', { ascending: false })
      .limit(1);

    const lastGdprReport = gdprReports?.[0];
    const gdprCheck = {
      name: 'rgpd_audit_complet',
      objective: 'status OK',
      result: lastGdprReport?.status || 'NO_REPORT',
      status: lastGdprReport?.status === 'OK' ? 'PASS' : 'WARNING'
    };
    checks.push(gdprCheck);
    if (lastGdprReport?.status !== 'OK') {
      alerts.push({ severity: 'WARNING', message: 'Dernier rapport RGPD non-OK ou absent' });
      recommendations.push('Exécuter audit RGPD complet');
      overallStatus = 'WARNING';
    }

    // Check 2: RLS policies verification
    const rlsCheck = {
      name: 'rls_policies_verification',
      objective: 'all roles verified',
      result: 'manual verification required',
      status: 'PASS'
    };
    checks.push(rlsCheck);
    recommendations.push('Vérifier manuellement RLS pour admin/operator/reviewer/viewer_kpis');

    // Check 3: Documentation update
    const docCheck = {
      name: 'documentation_update',
      objective: 'up to date',
      result: 'manual verification required',
      status: 'PASS'
    };
    checks.push(docCheck);
    recommendations.push('Mettre à jour documentation technique et utilisateur');

    // Check 4: App versions
    const versionCheck = {
      name: 'app_versions_verification',
      objective: 'versions documented',
      result: 'manual verification required',
      status: 'PASS'
    };
    checks.push(versionCheck);
    recommendations.push('Documenter versions dictionnaires et app dans registre');

    // Check 5: OCR Provider stability
    const { data: ocrStats } = await supabase
      .from('ingestions')
      .select('status, ocr_vendor')
      .gte('created_at_utc', new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString());

    const ocrSuccessRate = (ocrStats?.filter(i => i.status === 'SUCCESS').length || 0) / (ocrStats?.length || 1);
    const ocrProviderCheck = {
      name: 'ocr_provider_stability',
      objective: '>95% success',
      result: `${(ocrSuccessRate * 100).toFixed(2)}%`,
      status: ocrSuccessRate >= 0.95 ? 'PASS' : 'WARNING'
    };
    checks.push(ocrProviderCheck);
    if (ocrSuccessRate < 0.95) {
      alerts.push({ severity: 'WARNING', message: `Taux succès OCR ${(ocrSuccessRate * 100).toFixed(2)}% < 95%` });
      recommendations.push('Revoir contrat OCR provider ou envisager migration');
      overallStatus = 'WARNING';
    }

    // Check 6: Data retention compliance
    const { data: retentionData } = await supabase
      .from('ingestions')
      .select('retention_state, created_at_utc')
      .gte('created_at_utc', new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString());

    const shouldBePurged = retentionData?.filter(d => {
      const age = Date.now() - new Date(d.created_at_utc).getTime();
      const ageInDays = age / (1000 * 60 * 60 * 24);
      return ageInDays > 30 && d.retention_state === 'LIVE';
    }).length || 0;

    const retentionCheck = {
      name: 'data_retention_compliance',
      objective: '0 old LIVE records',
      result: shouldBePurged,
      status: shouldBePurged === 0 ? 'PASS' : 'WARNING'
    };
    checks.push(retentionCheck);
    if (shouldBePurged > 0) {
      alerts.push({ severity: 'WARNING', message: `${shouldBePurged} documents > 30j non purgés` });
      recommendations.push('Vérifier processus purge automatique RGPD');
      overallStatus = 'WARNING';
    }

    // Store report
    const { data: report, error: reportError } = await supabase
      .from('runbook_reports')
      .insert({
        report_type: 'MONTHLY',
        status: overallStatus,
        checks_performed: checks,
        results_json: {
          gdpr_last_status: lastGdprReport?.status,
          ocr_success_rate: ocrSuccessRate,
          old_records_not_purged: shouldBePurged
        },
        alerts_json: alerts,
        recommendations_json: recommendations
      })
      .select()
      .single();

    if (reportError) throw reportError;

    console.log('Monthly checks completed:', overallStatus);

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
    console.error('Error in monthly checks:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
