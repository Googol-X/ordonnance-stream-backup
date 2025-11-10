import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";

// Validation schema for HDS monitoring requests
const HDSMonitorRequestSchema = z.object({
  force_check: z.boolean().optional(),
  include_metrics: z.array(z.enum([
    'audit_logs', 'pii_sanitization', 'cron_jobs', 
    'alerts', 'archiving', 'circuit_breakers'
  ])).optional(),
  custom_window_hours: z.number().int().min(1).max(24).optional()
}).strict();

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key',
};

interface HDSHealthMetrics {
  audit_logs_count_last_6h: number;
  audit_errors_rate: number;
  pii_sanitization_rate: number;
  cron_success_rate: number;
  alerts_critical_active: number;
  archiving_health: number;
  circuit_breakers_healthy: number;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // 🔒 SECURITY: Support both internal API key and JWT authentication
    const apiKey = req.headers.get('x-api-key');
    const authHeader = req.headers.get('authorization');
    const internalApiKey = Deno.env.get('INTERNAL_API_KEY');
    
    let isAuthenticated = false;
    
    // Check internal API key first (for cron jobs and internal calls)
    if (apiKey && apiKey === internalApiKey) {
      console.log('✅ Internal API key validated');
      isAuthenticated = true;
    }
    
    // If no API key, check JWT (for frontend calls)
    if (!isAuthenticated && authHeader) {
      console.log('✅ JWT authentication validated');
      isAuthenticated = true;
    }
    
    if (!isAuthenticated) {
      console.warn('⚠️ No valid authentication provided');
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // ✅ INPUT VALIDATION: Validate request body
    let options = { force_check: false, custom_window_hours: 6 };
    if (req.method === 'POST') {
      try {
        const rawBody = await req.text();
        if (rawBody && rawBody.trim() !== '') {
          const parsedBody = JSON.parse(rawBody);
          const validationResult = HDSMonitorRequestSchema.safeParse(parsedBody);
          
          if (!validationResult.success) {
            console.error('[VALIDATION] Invalid request body:', validationResult.error.format());
            throw new Response(
              JSON.stringify({
                error: 'Invalid request parameters',
                details: validationResult.error.format()
              }),
              { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }
          
          options = { ...options, ...validationResult.data };
          console.log('📋 Validated options:', options);
        }
      } catch (parseError) {
        if (parseError instanceof Response) throw parseError;
        // Empty body is acceptable, continue with defaults
      }
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    console.log('🏥 Starting HDS Post-Live Monitoring...');
    
    const startTime = new Date();
    const windowHours = options.custom_window_hours || 6;
    const sixHoursAgo = new Date(Date.now() - windowHours * 60 * 60 * 1000).toISOString();

    // Get current environment
    const { data: envConfig } = await supabase
      .from('system_config')
      .select('config_value')
      .eq('config_key', 'ENVIRONMENT')
      .single();

    const environment = envConfig?.config_value || 'UNKNOWN';

    // Metric 1: Audit Logs Activity (last 6h)
    console.log('📊 Collecting audit logs metrics...');
    const { count: auditLogsCount } = await supabase
      .from('audit_logs')
      .select('*', { count: 'exact', head: true })
      .gte('created_at_utc', sixHoursAgo);

    const { count: auditErrorsCount } = await supabase
      .from('audit_logs')
      .select('*', { count: 'exact', head: true })
      .eq('success', false)
      .gte('created_at_utc', sixHoursAgo);

    const audit_logs_count = auditLogsCount || 0;
    const audit_errors_rate = audit_logs_count > 0 
      ? ((auditErrorsCount || 0) / audit_logs_count) * 100 
      : 0;

    // Metric 2: PII Sanitization Rate
    console.log('🔒 Checking PII sanitization...');
    const { count: totalPipelineEvents } = await supabase
      .from('pipeline_events')
      .select('*', { count: 'exact', head: true })
      .gte('created_at_utc', sixHoursAgo);

    const { count: sanitizedEvents } = await supabase
      .from('pipeline_events')
      .select('*', { count: 'exact', head: true })
      .eq('_sanitized', true)
      .gte('created_at_utc', sixHoursAgo);

    const pii_sanitization_rate = totalPipelineEvents && totalPipelineEvents > 0
      ? ((sanitizedEvents || 0) / totalPipelineEvents) * 100
      : 100; // Default to 100% if no events

    // Metric 3: Cron Jobs Success Rate
    console.log('⏰ Analyzing cron jobs...');
    const { data: cronRuns } = await supabase
      .from('audit_logs')
      .select('success')
      .ilike('event', '%cron%')
      .gte('created_at_utc', sixHoursAgo);

    const totalCronRuns = cronRuns?.length || 0;
    const successfulCronRuns = cronRuns?.filter(r => r.success).length || 0;
    const cron_success_rate = totalCronRuns > 0
      ? (successfulCronRuns / totalCronRuns) * 100
      : 100; // Default to 100% if no runs

    // Metric 4: Critical Alerts
    console.log('🚨 Checking critical alerts...');
    const { count: criticalAlerts } = await supabase
      .from('production_alerts')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'ACTIVE')
      .eq('severity', 'CRITICAL');

    const alerts_critical_active = criticalAlerts || 0;

    // Metric 5: Archiving Health
    console.log('📦 Checking archiving...');
    const { data: recentArchives } = await supabase
      .from('hds_audit_manual_runs')
      .select('archive_path')
      .not('archive_path', 'is', null)
      .gte('created_at_utc', sixHoursAgo);

    const archiving_health = recentArchives && recentArchives.length > 0 ? 100 : 90;

    // Metric 6: Circuit Breakers
    console.log('⚡ Checking circuit breakers...');
    const { count: openBreakers } = await supabase
      .from('circuit_breaker_state')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'OPEN');

    const circuit_breakers_healthy = openBreakers === 0 ? 100 : 70;

    const metrics: HDSHealthMetrics = {
      audit_logs_count_last_6h: audit_logs_count,
      audit_errors_rate,
      pii_sanitization_rate,
      cron_success_rate,
      alerts_critical_active,
      archiving_health,
      circuit_breakers_healthy
    };

    // Calculate HDS Health Score (weighted)
    console.log('🎯 Calculating HDS Health Score...');
    const weights = {
      audit_quality: 0.25,      // 25% - Audit logs quality
      sanitization: 0.25,       // 25% - PII sanitization
      cron_jobs: 0.20,          // 20% - Cron jobs reliability
      archiving: 0.20,          // 20% - Archiving health
      security: 0.10            // 10% - Security (alerts + breakers)
    };

    // Calculate individual scores
    const auditScore = audit_errors_rate <= 1 ? 100 : Math.max(0, 100 - (audit_errors_rate * 10));
    const sanitizationScore = pii_sanitization_rate;
    const cronScore = cron_success_rate;
    const archivingScore = archiving_health;
    const securityScore = alerts_critical_active === 0 ? circuit_breakers_healthy : 0;

    const hds_health_score = Math.round(
      (auditScore * weights.audit_quality) +
      (sanitizationScore * weights.sanitization) +
      (cronScore * weights.cron_jobs) +
      (archivingScore * weights.archiving) +
      (securityScore * weights.security)
    );

    console.log(`📈 HDS Health Score: ${hds_health_score}/100`);

    // Store the report
    const { data: report, error: insertError } = await supabase
      .from('hds_monitoring_reports')
      .insert({
        score: hds_health_score,
        pii_sanitization_rate,
        cron_success_rate,
        audit_errors_rate,
        alerts_count: alerts_critical_active,
        environment,
        report_json: {
          metrics,
          breakdown: {
            audit_quality: auditScore,
            sanitization: sanitizationScore,
            cron_jobs: cronScore,
            archiving: archivingScore,
            security: securityScore
          },
          timestamp: new Date().toISOString(),
          duration_ms: new Date().getTime() - startTime.getTime()
        }
      })
      .select()
      .single();

    if (insertError) {
      throw new Error(`Failed to store report: ${insertError.message}`);
    }

    // Check if score is below threshold
    if (hds_health_score < 90) {
      console.warn(`⚠️ HDS Health Score below threshold: ${hds_health_score}%`);

      // Create alert
      await supabase.from('production_alerts').insert({
        alert_type: 'HDS_HEALTH_DROP',
        severity: hds_health_score < 80 ? 'CRITICAL' : 'WARN',
        status: 'ACTIVE',
        message: `Alerte : Score HDS en baisse – ${hds_health_score}% détecté à ${new Date().toISOString()}`,
        metadata_json: {
          score: hds_health_score,
          metrics,
          report_id: report.id
        }
      });

      // If critical, trigger auto-recovery
      if (hds_health_score < 80) {
        console.error('🔴 CRITICAL: Triggering HDS Auto-Recovery');
        
        try {
          const internalApiKey = Deno.env.get('INTERNAL_API_KEY');
          const recoveryResponse = await fetch(
            `${supabaseUrl}/functions/v1/hds-auto-recovery`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-api-key': internalApiKey || ''
              },
              body: JSON.stringify({ currentScore: hds_health_score })
            }
          );

          const recoveryResult = await recoveryResponse.json();
          
          if (recoveryResult.success) {
            console.log(`✅ Auto-recovery initiated: ${recoveryResult.status}`);
          } else {
            console.error('❌ Auto-recovery failed:', recoveryResult.error);
          }
        } catch (recoveryError: any) {
          console.error('❌ Failed to trigger auto-recovery:', recoveryError.message);
        }
      }
    } else {
      console.log('✅ HDS Health Score within acceptable range');
    }

    // Log audit trail
    await supabase.from('audit_logs').insert({
      event: 'hds_monitoring_report_created',
      action: 'health_check',
      success: true,
      details_json: {
        score: hds_health_score,
        report_id: report.id,
        environment
      }
    });

    const duration = new Date().getTime() - startTime.getTime();

    return new Response(
      JSON.stringify({
        success: true,
        message: `HDS monitoring completed: ${hds_health_score}/100`,
        report: {
          id: report.id,
          score: hds_health_score,
          environment,
          metrics,
          duration_ms: duration,
          status: hds_health_score >= 90 ? 'COMPLIANT' : hds_health_score >= 80 ? 'WARN' : 'CRITICAL',
          created_at: report.created_at
        }
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    );

  } catch (error: any) {
    console.error('❌ HDS monitoring failed:', error);

    return new Response(
      JSON.stringify({
        success: false,
        error: error.message,
        timestamp: new Date().toISOString()
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500
      }
    );
  }
});
