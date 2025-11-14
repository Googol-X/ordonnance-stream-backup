import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { requireAuth } from "../_shared/security-v2.ts";

// ✅ Error sanitization - Prevent information leakage
function generateSupportCode(): string {
  return `GL-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
}

function sanitizeGoLiveError(error: any, context: string, supportCode: string): string {
  // Log detailed error internally for debugging
  console.error(`[GO_LIVE][${context}][${supportCode}] Detailed error:`, {
    message: error.message,
    stack: error.stack,
    name: error.name,
    context,
    timestamp: new Date().toISOString()
  });
  
  // Return generic message to client based on context
  const genericMessages: Record<string, string> = {
    'monitoring': 'Unable to validate system health status',
    'report': 'Unable to generate compliance report',
    'switch': 'Unable to activate production mode',
    'rls': 'Unable to verify database security configuration',
    'archive': 'Unable to verify archival system',
    'validation': 'Go Live validation process encountered an error',
    'default': 'Go Live process encountered an unexpected error'
  };
  
  const message = genericMessages[context] || genericMessages['default'];
  return `${message}. Support code: ${supportCode}`;
}

const GoLiveRequestSchema = z.object({
  phase: z.enum(['validate_only', 'execute']).optional().default('execute'),
  force: z.boolean().optional().default(false),
  dry_run: z.boolean().optional().default(false)
}).strict();

const GoLiveValidationCriteria = z.object({
  hds_health_score: z.number().min(90),
  pii_sanitization_rate: z.number().min(99),
  cron_success_rate: z.number().min(95),
  alerts_critical_active: z.number().max(0),
  archive_status: z.enum(['active']),
  e2e_pass_rate: z.number().min(95),
  audit_errors_rate: z.number().max(5),
  rls_enabled_tables: z.number().min(41)
});

interface GoLiveMetrics {
  hds_health_score: number;
  pii_sanitization_rate: number;
  cron_success_rate: number;
  alerts_critical_active: number;
  archive_status: string;
  e2e_pass_rate: number;
  audit_errors_rate: number;
  rls_enabled_tables: number;
}

interface ValidationCriterion {
  key: string;
  label: string;
  required: number | string;
  actual: number | string;
  status: 'pass' | 'fail';
  severity: 'critical' | 'warning';
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const validated = GoLiveRequestSchema.parse(body);
    
    // Allow INTERNAL_API_KEY for dry_run validation checks
    const internalApiKey = Deno.env.get('INTERNAL_API_KEY');
    const providedApiKey = req.headers.get('x-api-key');
    
    let ctx: any = null;
    const isDryRun = validated.phase === 'validate_only' && validated.dry_run === true;
    
    if (isDryRun && providedApiKey === internalApiKey) {
      console.log('[GO_LIVE] Dry-run validation request with internal API key');
      // Create a fake context for dry_run
      ctx = { userId: '00000000-0000-0000-0000-000000000000' };
    } else {
      // Regular admin authentication required for execute phase
      ctx = await requireAuth(req, ['admin']);
    }
    
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);
    
    // Extract Authorization header for downstream function calls
    const authHeader = req.headers.get('Authorization') || '';

    console.log(`[GO_LIVE] Starting phase: ${validated.phase}`);

    // ==================== PHASE 1: Collect Metrics ====================
    
    const supportCode = generateSupportCode();
    console.log(`[GO_LIVE] Starting metrics collection. Support code: ${supportCode}`);
    
    // 1. Call hds-postlive-monitor with robust error handling
    console.log(`[GO_LIVE][${supportCode}] Calling hds-postlive-monitor...`);
    const monitorResponse = await supabase.functions.invoke('hds-postlive-monitor', {
      body: { force_check: true },
      headers: {
        'x-api-key': internalApiKey || Deno.env.get('INTERNAL_API_KEY') || ''
      }
    });

    if (monitorResponse.error) {
      console.error(`[GO_LIVE][${supportCode}] hds-postlive-monitor error:`, {
        error: monitorResponse.error,
        message: typeof monitorResponse.error === 'string' ? monitorResponse.error : JSON.stringify(monitorResponse.error)
      });
      throw new Error(sanitizeGoLiveError(
        new Error(`Monitor check failed: ${JSON.stringify(monitorResponse.error)}`), 
        'monitoring', 
        supportCode
      ));
    }

    console.log(`[GO_LIVE][${supportCode}] Monitor response received:`, {
      hasData: !!monitorResponse.data,
      score: monitorResponse.data?.report?.score
    });

    const monitorData = monitorResponse.data;

    // 2. Call generate-hds-go-live-report with robust error handling
    console.log(`[GO_LIVE][${supportCode}] Calling generate-hds-go-live-report...`);
    const reportResponse = await supabase.functions.invoke('generate-hds-go-live-report', {
      body: {},
      headers: {
        'x-internal-key': internalApiKey || Deno.env.get('INTERNAL_API_KEY') || ''
      }
    });

    if (reportResponse.error) {
      console.error(`[GO_LIVE][${supportCode}] generate-hds-go-live-report error:`, {
        error: reportResponse.error,
        message: typeof reportResponse.error === 'string' ? reportResponse.error : JSON.stringify(reportResponse.error)
      });
      throw new Error(sanitizeGoLiveError(
        new Error(`Report generation failed: ${JSON.stringify(reportResponse.error)}`),
        'report',
        supportCode
      ));
    }

    console.log(`[GO_LIVE][${supportCode}] Report response received`);
    const reportData = reportResponse.data;

    // 3. Get critical alerts count
    const { count: criticalAlertsCount } = await supabase
      .from('production_alerts')
      .select('*', { count: 'exact', head: true })
      .eq('severity', 'CRITICAL')
      .eq('status', 'ACTIVE');

    // 4. Check archive status
    const { data: archiveFiles } = await supabase.storage
      .from('hds-archive')
      .list('certifications', { limit: 1 });
    
    const archiveStatus = archiveFiles && archiveFiles.length > 0 ? 'active' : 'inactive';

    // 5. Check RLS enabled tables
    let rlsEnabledCount = 0;
    try {
      const { data: rlsTables, error: rlsError } = await supabase.rpc('check_rls_status');
      if (!rlsError && rlsTables) {
        rlsEnabledCount = rlsTables.filter((t: any) => t.rls_enabled).length;
        console.log(`[GO_LIVE][${supportCode}] RLS check: ${rlsEnabledCount} tables with RLS enabled`);
      } else if (rlsError) {
        console.error(`[GO_LIVE][${supportCode}] RLS check error:`, rlsError);
      }
    } catch (err) {
      console.error(`[GO_LIVE][${supportCode}] Failed to check RLS status:`, err);
      rlsEnabledCount = 0;
    }

    // 6. Get E2E pass rate from recent test (from preprod_reports, not pipeline_events)
    const { data: e2eResults } = await supabase
      .from('preprod_reports')
      .select('report_json')
      .eq('report_type', 'e2e_4channels')
      .order('created_at_utc', { ascending: false })
      .limit(1)
      .single();

    const e2ePassRate = e2eResults?.report_json?.pass_rate || 0;

    // Compile metrics (extract from nested report objects)
    const metrics: GoLiveMetrics = {
      hds_health_score: monitorData?.report?.score || 0,
      pii_sanitization_rate: monitorData?.report?.metrics?.pii_sanitization_rate || 0,
      cron_success_rate: monitorData?.report?.metrics?.cron_success_rate || 0,
      alerts_critical_active: criticalAlertsCount || 0,
      archive_status: archiveStatus,
      e2e_pass_rate: e2ePassRate,
      audit_errors_rate: monitorData?.report?.metrics?.audit_errors_rate || 0,
      rls_enabled_tables: rlsEnabledCount
    };

    console.log('[GO_LIVE] Metrics collected:', metrics);

    // ==================== PHASE 2: Validate Criteria ====================
    
    const validationResult = GoLiveValidationCriteria.safeParse(metrics);
    
    const criteria: ValidationCriterion[] = [
      {
        key: 'hds_health_score',
        label: 'Score HDS',
        required: 90,
        actual: metrics.hds_health_score,
        status: metrics.hds_health_score >= 90 ? 'pass' : 'fail',
        severity: 'critical'
      },
      {
        key: 'pii_sanitization_rate',
        label: 'PII Sanitization',
        required: 99,
        actual: metrics.pii_sanitization_rate,
        status: metrics.pii_sanitization_rate >= 99 ? 'pass' : 'fail',
        severity: 'critical'
      },
      {
        key: 'cron_success_rate',
        label: 'Cron Success Rate',
        required: 95,
        actual: metrics.cron_success_rate,
        status: metrics.cron_success_rate >= 95 ? 'pass' : 'fail',
        severity: 'critical'
      },
      {
        key: 'alerts_critical_active',
        label: 'Critical Alerts',
        required: 0,
        actual: metrics.alerts_critical_active,
        status: metrics.alerts_critical_active === 0 ? 'pass' : 'fail',
        severity: 'critical'
      },
      {
        key: 'archive_status',
        label: 'Archive Status',
        required: 'active',
        actual: metrics.archive_status,
        status: metrics.archive_status === 'active' ? 'pass' : 'fail',
        severity: 'critical'
      },
      {
        key: 'e2e_pass_rate',
        label: 'E2E Pass Rate',
        required: 95,
        actual: metrics.e2e_pass_rate,
        status: metrics.e2e_pass_rate >= 95 ? 'pass' : 'fail',
        severity: 'critical'
      },
      {
        key: 'audit_errors_rate',
        label: 'Audit Error Rate',
        required: 5,
        actual: metrics.audit_errors_rate,
        status: metrics.audit_errors_rate <= 5 ? 'pass' : 'fail',
        severity: 'warning'
      },
      {
        key: 'rls_enabled_tables',
        label: 'RLS Enabled Tables',
        required: 41,
        actual: metrics.rls_enabled_tables,
        status: metrics.rls_enabled_tables >= 41 ? 'pass' : 'fail',
        severity: 'critical'
      }
    ];

    const allPassed = criteria.every(c => c.status === 'pass');
    const failures = criteria.filter(c => c.status === 'fail');

    console.log(`[GO_LIVE] Validation result: ${allPassed ? 'PASSED' : 'FAILED'} (${failures.length} failures)`);

    // If validate_only phase, return results
    if (validated.phase === 'validate_only') {
      return new Response(JSON.stringify({
        success: allPassed,
        all_passed: allPassed,
        criteria,
        metrics,
        failures: failures.map(f => ({
          criterion: f.key,
          label: f.label,
          required: f.required,
          actual: f.actual,
          severity: f.severity
        }))
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // ==================== PHASE 3: Handle Validation Results ====================
    
    if (!allPassed && !validated.force) {
      // BLOCKED - Generate detailed report
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const blockReport = {
        status: 'BLOCKED',
        timestamp: new Date().toISOString(),
        reason: 'HDS Go Live validation failed',
        failures: failures.map(f => ({
          criterion: f.key,
          label: f.label,
          required: f.required,
          actual: f.actual,
          severity: f.severity
        })),
        metrics,
        recommendations: [
          'Resolve critical alerts before retry',
          'Improve PII sanitization coverage',
          'Run audit-logs-cleanup to clear old data',
          'Check cron job execution logs'
        ],
        next_steps: [
          'Fix identified issues',
          'Re-run: hds-go-live-orchestrator',
          'Contact HDS admin for assistance'
        ]
      };

      // Log to pipeline_events
      await supabase.from('pipeline_events').insert({
        event: 'hds_go_live_blocked',
        step: 'validation',
        status: 'FAILED',
        error_message: `${failures.length} criteria failed`,
        payload_json: blockReport
      });

      // Create production alert
      await supabase.from('production_alerts').insert({
        alert_type: 'HDS_GO_LIVE_REFUSED',
        severity: 'CRITICAL',
        status: 'ACTIVE',
        message: `Go Live HDS refused - ${failures.length} criteria failed`,
        metadata_json: {
          score: metrics.hds_health_score,
          failures: failures.map(f => ({
            criterion: f.key,
            expected: f.required,
            actual: f.actual
          })),
          blocked_at: new Date().toISOString()
        }
      });

      console.log('[GO_LIVE] Blocked - Report generated');

      return new Response(JSON.stringify({
        success: false,
        status: 'BLOCKED',
        message: `Go Live blocked: ${failures.length} criteria failed`,
        failures: blockReport.failures,
        report: blockReport
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // ==================== PHASE 4: Execute Production Switch ====================
    
    console.log(`[GO_LIVE][${supportCode}] All validations passed - Executing production switch`);

    // Call hds-auto-correction to switch to production
    const { data: correctionData, error: correctionError } = await supabase.functions.invoke('hds-auto-correction', {
      body: {
        force: validated.force,
        skipE2E: true,  // Already validated
        skipHDSReport: true,  // Already generated
        dryRun: false
      },
      headers: {
        'Authorization': authHeader
      }
    });

    if (correctionError) {
      throw new Error(sanitizeGoLiveError(correctionError, 'switch', supportCode));
    }

    // Archive certification
    const certificationTimestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const certification = {
      status: 'CERTIFIED',
      timestamp: new Date().toISOString(),
      metrics,
      criteria: criteria.map(c => ({ key: c.key, label: c.label, status: c.status })),
      certified_by: ctx.userId,
      environment: 'PRODUCTION',
      score: metrics.hds_health_score
    };

    await supabase.storage
      .from('hds-archive')
      .upload(
        `certifications/AUDIT_HDS_CERTIFIED_${certificationTimestamp}.json`,
        JSON.stringify(certification, null, 2),
        { contentType: 'application/json' }
      );

    // Log success
    await supabase.from('pipeline_events').insert({
      event: 'hds_go_live_success',
      step: 'production_activated',
      status: 'SUCCESS',
      payload_json: {
        score: metrics.hds_health_score,
        certified_at: new Date().toISOString(),
        certified_by: ctx.userId
      }
    });

    console.log(`[GO_LIVE][${supportCode}] Production activated successfully`);

    return new Response(JSON.stringify({
      success: true,
      status: 'CERTIFIED',
      message: 'Production HDS successfully activated',
      support_code: supportCode,
      metrics,
      certification,
      correction_result: correctionData
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error: any) {
    // Generate support code if not already set
    const errorSupportCode = generateSupportCode();
    
    // Handle both Error objects and plain objects
    let errorMessage = 'Unknown error';
    let errorStack = '';
    
    if (error instanceof Error) {
      errorMessage = error.message || 'Error without message';
      errorStack = error.stack || '';
    } else if (typeof error === 'string') {
      errorMessage = error;
    } else if (error && typeof error === 'object') {
      errorMessage = error.message || JSON.stringify(error);
      errorStack = error.stack || '';
    }
    
    // Log detailed error for internal debugging
    console.error(`[GO_LIVE][${errorSupportCode}] Unexpected error:`, {
      message: errorMessage,
      stack: errorStack,
      type: typeof error,
      error: error,
      timestamp: new Date().toISOString()
    });
    
    // Return sanitized error to client
    const sanitizedMessage = errorMessage.includes('Support code:')
      ? errorMessage  // Already sanitized
      : sanitizeGoLiveError(new Error(errorMessage), 'validation', errorSupportCode);
    
    return new Response(JSON.stringify({
      success: false,
      error: sanitizedMessage,
      support_code: errorSupportCode
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
