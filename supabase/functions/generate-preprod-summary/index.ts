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

    // Fetch all recent reports
    const { data: reports } = await supabase
      .from('preprod_reports')
      .select('*')
      .order('created_at_utc', { ascending: false })
      .limit(10);

    if (!reports || reports.length === 0) {
      throw new Error('No validation reports found. Run validations first.');
    }

    // Group reports by type (get most recent of each type)
    const reportsByType: any = {};
    for (const report of reports) {
      if (!reportsByType[report.report_type]) {
        reportsByType[report.report_type] = report;
      }
    }

    // Check required report types
    const requiredTypes = ['preflight', 'quality', 'rgpd', 'notif'];
    const missingTypes = requiredTypes.filter(type => !reportsByType[type]);

    if (missingTypes.length > 0) {
      throw new Error(`Missing validation reports: ${missingTypes.join(', ')}`);
    }

    // Calculate overall metrics
    const totalChecks = Object.values(reportsByType).reduce((sum: number, r: any) => 
      sum + (r.total_checks || 0), 0);
    const totalPassed = Object.values(reportsByType).reduce((sum: number, r: any) => 
      sum + (r.passed_checks || 0), 0);
    const totalFailed = Object.values(reportsByType).reduce((sum: number, r: any) => 
      sum + (r.failed_checks || 0), 0);
    const totalWarnings = Object.values(reportsByType).reduce((sum: number, r: any) => 
      sum + (r.warnings_count || 0), 0);

    // Determine overall status
    const hasBlockedReports = Object.values(reportsByType).some((r: any) => 
      r.status === 'BLOCKED' || r.status === 'FAIL');
    const hasWarnings = Object.values(reportsByType).some((r: any) => 
      r.status === 'WARN' || r.status === 'WARNINGS');

    let finalStatus = 'READY_FOR_GO_ON';
    if (hasBlockedReports) {
      finalStatus = 'BLOCKED';
    } else if (hasWarnings) {
      finalStatus = 'READY_WITH_WARNINGS';
    }

    // Get dictionaries versions
    const { data: testsDict } = await supabase
      .from('dictionnaire_tests')
      .select('test_key')
      .limit(1);
    
    const { data: urgencesDict } = await supabase
      .from('dictionnaire_urgences')
      .select('rule_key')
      .limit(1);

    const { data: preanalDict } = await supabase
      .from('dictionnaire_preanalytiques')
      .select('test_key')
      .limit(1);

    // Count validated modules
    const validatedModules = Object.entries(reportsByType)
      .filter(([_, report]: [string, any]) => report.status === 'PASS')
      .length;

    const summary = {
      timestamp: new Date().toISOString(),
      environment: 'PREPROD',
      final_status: finalStatus,
      validation_results: {
        preflight: reportsByType.preflight?.status || 'NOT_RUN',
        quality: reportsByType.quality?.status || 'NOT_RUN',
        rgpd: reportsByType.rgpd?.status || 'NOT_RUN',
        notifications: reportsByType.notif?.status || 'NOT_RUN'
      },
      metrics: {
        total_checks: totalChecks,
        passed_checks: totalPassed,
        failed_checks: totalFailed,
        warnings_count: totalWarnings,
        pass_rate: totalChecks > 0 ? ((totalPassed / totalChecks) * 100).toFixed(2) : 0
      },
      quality_metrics: {
        quality_score: reportsByType.quality?.score || 0,
        documents_tested: reportsByType.quality?.total_checks || 0
      },
      dictionaries: {
        tests: testsDict ? 'LOADED' : 'EMPTY',
        urgences: urgencesDict ? 'LOADED' : 'EMPTY',
        preanalytiques: preanalDict ? 'LOADED' : 'EMPTY'
      },
      modules_validated: validatedModules,
      modules_total: 4,
      reports: reportsByType
    };

    // Generate blocking issues list if any
    const blockingIssues: string[] = [];
    if (reportsByType.preflight?.status === 'BLOCKED') {
      const errors = reportsByType.preflight.errors_json || [];
      blockingIssues.push(...errors.filter((e: any) => e.blocking).map((e: any) => e.message));
    }
    if (reportsByType.notif?.status === 'FAIL') {
      const checks = reportsByType.notif.details_json?.checks || [];
      blockingIssues.push(...checks.filter((c: any) => c.blocking && !c.passed).map((c: any) => c.details));
    }

    // Save summary report
    await supabase.from('preprod_reports').insert({
      report_type: 'summary',
      status: finalStatus,
      total_checks: totalChecks,
      passed_checks: totalPassed,
      failed_checks: totalFailed,
      warnings_count: totalWarnings,
      details_json: summary,
      errors_json: blockingIssues
    });

    return new Response(
      JSON.stringify({
        status: finalStatus,
        runtime_ms: Date.now() - startTime,
        summary,
        blocking_issues: blockingIssues,
        recommendation: finalStatus === 'BLOCKED' 
          ? 'Fix blocking issues before proceeding'
          : finalStatus === 'READY_WITH_WARNINGS'
          ? 'Review warnings, then proceed if acceptable'
          : 'System ready for production deployment'
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    );
  } catch (error: any) {
    console.error('Error in generate-preprod-summary:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      }
    );
  }
});
