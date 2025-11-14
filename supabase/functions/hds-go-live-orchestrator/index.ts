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
  console.error(`[GO_LIVE][${context}][${supportCode}] Detailed error:`, {
    message: error.message,
    stack: error.stack,
    name: error.name,
    context,
    timestamp: new Date().toISOString()
  });
  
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
    
    const internalApiKey = Deno.env.get('INTERNAL_API_KEY');
    const providedApiKey = req.headers.get('x-api-key');
    
    let ctx: any = null;
    const isDryRun = validated.phase === 'validate_only' && validated.dry_run === true;
    
    if (isDryRun && providedApiKey === internalApiKey) {
      console.log('[GO_LIVE] Dry-run validation request with internal API key');
      ctx = { userId: '00000000-0000-0000-0000-000000000000' };
    } else {
      ctx = await requireAuth(req, ['admin']);
    }
    
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);
    
    const authHeader = req.headers.get('Authorization') || '';
    const supportCode = generateSupportCode();
    
    console.log(`[GO_LIVE][${supportCode}] Starting phase: ${validated.phase}`);

    // ==================== PHASE 1: Collect Metrics (using Service Role Key) ====================
    
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    
    // 1. Call hds-postlive-monitor with Service Role authentication
    console.log(`[GO_LIVE][${supportCode}] Calling hds-postlive-monitor with Service Role Key...`);
    const monitorFetch = await fetch(`${supabaseUrl}/functions/v1/hds-postlive-monitor`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${serviceRoleKey}`
      },
      body: JSON.stringify({ force_check: true })
    });

    if (!monitorFetch.ok) {
      const errorText = await monitorFetch.text();
      console.error(`[GO_LIVE][${supportCode}] hds-postlive-monitor error:`, {
        status: monitorFetch.status,
        error: errorText
      });
      throw new Error(sanitizeGoLiveError(
        new Error(`Monitor check failed: ${monitorFetch.status}`), 
        'monitoring', 
        supportCode
      ));
    }

    const monitorData = await monitorFetch.json();
    console.log(`[GO_LIVE][${supportCode}] Monitor response: score=${monitorData?.report?.score}`);

    // 2. Call generate-hds-go-live-report with Service Role authentication
    console.log(`[GO_LIVE][${supportCode}] Calling generate-hds-go-live-report with Service Role Key...`);
    const reportFetch = await fetch(`${supabaseUrl}/functions/v1/generate-hds-go-live-report`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${serviceRoleKey}`
      },
      body: JSON.stringify({})
    });

    if (!reportFetch.ok) {
      const errorText = await reportFetch.text();
      console.error(`[GO_LIVE][${supportCode}] generate-hds-go-live-report error:`, {
        status: reportFetch.status,
        error: errorText
      });
      throw new Error(sanitizeGoLiveError(
        new Error(`Report generation failed: ${reportFetch.status}`),
        'report',
        supportCode
      ));
    }

    const reportDataResponse = await reportFetch.json();
    const reportData = reportDataResponse.report;
    console.log(`[GO_LIVE][${supportCode}] Report received`);

    // 3-6. Collect remaining metrics
    const { count: criticalAlertsCount } = await supabase
      .from('production_alerts')
      .select('*', { count: 'exact', head: true })
      .eq('severity', 'CRITICAL')
      .eq('status', 'ACTIVE');

    const { data: archiveFiles } = await supabase.storage
      .from('hds-archive')
      .list('certifications', { limit: 1 });
    const archiveStatus = archiveFiles && archiveFiles.length > 0 ? 'active' : 'inactive';

    let rlsEnabledCount = 0;
    try {
      const { data: rlsTables } = await supabase.rpc('check_rls_status');
      if (rlsTables) {
        rlsEnabledCount = rlsTables.filter((t: any) => t.rls_enabled).length;
      }
    } catch (err) {
      console.error(`[GO_LIVE][${supportCode}] RLS check failed:`, err);
    }

    const { data: e2eResults } = await supabase
      .from('preprod_reports')
      .select('report_json')
      .eq('report_type', 'e2e_4channels')
      .order('created_at_utc', { ascending: false })
      .limit(1)
      .single();

    const e2ePassRate = e2eResults?.report_json?.pass_rate || 0;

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
    
    const criteria: ValidationCriterion[] = [
      { key: 'hds_health_score', label: 'Score HDS', required: 90, actual: metrics.hds_health_score, status: metrics.hds_health_score >= 90 ? 'pass' : 'fail', severity: 'critical' },
      { key: 'pii_sanitization_rate', label: 'PII Sanitization', required: 99, actual: metrics.pii_sanitization_rate, status: metrics.pii_sanitization_rate >= 99 ? 'pass' : 'fail', severity: 'critical' },
      { key: 'cron_success_rate', label: 'Cron Success Rate', required: 95, actual: metrics.cron_success_rate, status: metrics.cron_success_rate >= 95 ? 'pass' : 'fail', severity: 'critical' },
      { key: 'alerts_critical_active', label: 'Critical Alerts', required: 0, actual: metrics.alerts_critical_active, status: metrics.alerts_critical_active === 0 ? 'pass' : 'fail', severity: 'critical' },
      { key: 'archive_status', label: 'Archive Status', required: 'active', actual: metrics.archive_status, status: metrics.archive_status === 'active' ? 'pass' : 'fail', severity: 'critical' },
      { key: 'e2e_pass_rate', label: 'E2E Pass Rate', required: 95, actual: metrics.e2e_pass_rate, status: metrics.e2e_pass_rate >= 95 ? 'pass' : 'fail', severity: 'critical' },
      { key: 'audit_errors_rate', label: 'Audit Errors Rate', required: 5, actual: metrics.audit_errors_rate, status: metrics.audit_errors_rate <= 5 ? 'pass' : 'fail', severity: 'warning' },
      { key: 'rls_enabled_tables', label: 'RLS Tables', required: 41, actual: metrics.rls_enabled_tables, status: metrics.rls_enabled_tables >= 41 ? 'pass' : 'fail', severity: 'critical' }
    ];

    if (validated.phase === 'validate_only') {
      return new Response(
        JSON.stringify({ success: true, phase: 'validate_only', metrics, criteria, validation_passed: GoLiveValidationCriteria.safeParse(metrics).success, support_code: supportCode }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // ==================== PHASE 3: Validate or Force ====================

    const failedCriteria = criteria.filter(c => c.status === 'fail' && c.severity === 'critical');
    
    if (failedCriteria.length > 0 && !validated.force) {
      console.error('[GO_LIVE] Validation failed - blocking', failedCriteria);
      
      await supabase.from('pipeline_events').insert({
        doc_id: 'GO_LIVE_BLOCKED',
        step: 'go_live_validation',
        status: 'BLOCKED',
        error_message: `Validation failed: ${failedCriteria.length} criteria not met`,
        payload_json: { support_code: supportCode, failed_criteria: failedCriteria, metrics }
      });

      await supabase.from('production_alerts').insert({
        alert_type: 'go_live_blocked',
        severity: 'CRITICAL',
        message: `Go Live blocked: ${failedCriteria.length} criteria failed`,
        metadata_json: { support_code: supportCode, failed_criteria: failedCriteria }
      });

      return new Response(
        JSON.stringify({ success: false, phase: 'validation_failed', blocked: true, failed_criteria: failedCriteria, metrics, criteria, message: 'Go Live blocked. Use force=true to override.', support_code: supportCode }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // ==================== PHASE 4: Execute Production Switch ====================

    console.log('[GO_LIVE] Executing production switch...');

    const switchResponse = await supabase.functions.invoke('hds-auto-correction', {
      body: { target_environment: 'PRODUCTION', force: true, executed_by: ctx.userId },
      headers: { Authorization: authHeader }
    });

    if (switchResponse.error) {
      console.error('[GO_LIVE] Production switch failed:', switchResponse.error);
      throw new Error(sanitizeGoLiveError(new Error(`Failed to switch to production`), 'switch', supportCode));
    }

    const certificationArchive = {
      timestamp: new Date().toISOString(),
      support_code: supportCode,
      executed_by: ctx.userId,
      metrics,
      criteria,
      forced: validated.force || false
    };

    const archivePath = `certifications/GO_LIVE_${Date.now()}.json`;
    await supabase.storage.from('hds-archive').upload(archivePath, JSON.stringify(certificationArchive, null, 2));

    await supabase.from('pipeline_events').insert({
      doc_id: 'GO_LIVE_SUCCESS',
      step: 'go_live_complete',
      status: 'SUCCESS',
      payload_json: { support_code: supportCode, metrics, archive_path: archivePath }
    });

    console.log('[GO_LIVE] Production Go Live complete');

    return new Response(
      JSON.stringify({ success: true, phase: 'execute_complete', metrics, criteria, archive_path: archivePath, switch_result: switchResponse.data, support_code: supportCode }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    const supportCode = generateSupportCode();
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(`[GO_LIVE][${supportCode}] Unexpected error:`, { message: errorMessage, stack: error instanceof Error ? error.stack : '', type: typeof error, error, timestamp: new Date().toISOString() });
    return new Response(JSON.stringify({ success: false, error: errorMessage, support_code: supportCode }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
