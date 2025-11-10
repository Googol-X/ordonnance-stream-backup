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
    const internalApiKey = Deno.env.get('INTERNAL_API_KEY');

    console.log('📦 Generating HDS certification archive...');

    // 1. Collect current HDS metrics
    const { data: monitorData, error: monitorError } = await supabase.functions.invoke('hds-postlive-monitor', {
      body: { force_check: true, include_metrics: true },
      headers: { 'x-api-key': internalApiKey || '' }
    });

    if (monitorError) {
      throw new Error(`Failed to collect HDS metrics: ${monitorError.message}`);
    }

    const timestamp = new Date().toISOString();
    const score = monitorData?.report?.score || 0;
    const metrics = monitorData?.report?.metrics || {};

    // 2. Build certification report
    const certificationReport = {
      status: score >= 90 ? 'HDS_COMPLIANT' : 'HDS_WARNING',
      timestamp,
      score,
      metrics: {
        pii_sanitization_rate: metrics.pii_sanitization_rate || 0,
        cron_success_rate: metrics.cron_success_rate || 0,
        alerts_critical_active: metrics.alerts_critical_active || 0,
        audit_errors_rate: metrics.audit_errors_rate || 0,
        archiving_health: metrics.archiving_health || 0,
        security_health: metrics.security_health || 0,
        audit_quality: metrics.audit_quality || 0
      },
      environment: 'PRODUCTION',
      certified_by: 'generate-certification-archive',
      certification_tag: `production-certified-hds-v${Date.now()}`,
      details: {
        hds_locked: true,
        certification_date: timestamp,
        next_audit_date: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString(), // +6 months
        compliance_notes: score >= 90 
          ? 'All criteria met for HDS certification'
          : `Score ${score}/100 - Review metrics before final certification`
      }
    };

    // 3. Upload to storage
    const fileName = `AUDIT_HDS_CERTIFIED_${Date.now()}.json`;
    const filePath = `certifications/${fileName}`;
    
    const { error: uploadError } = await supabase.storage
      .from('hds-archive')
      .upload(filePath, JSON.stringify(certificationReport, null, 2), {
        contentType: 'application/json',
        upsert: false
      });

    if (uploadError) {
      throw new Error(`Failed to upload certification: ${uploadError.message}`);
    }

    console.log(`✅ Uploaded certification to: hds-archive/${filePath}`);

    // 4. Record in hds_audit_manual_runs
    const { data: auditRun, error: auditError } = await supabase
      .from('hds_audit_manual_runs')
      .insert({
        executed_by: null,
        score,
        status: certificationReport.status,
        archive_path: `hds-archive/${filePath}`,
        pii_rate: metrics.pii_sanitization_rate || 0,
        cron_rate: metrics.cron_success_rate || 0,
        alert_count: metrics.alerts_critical_active || 0,
        error_rate: metrics.audit_errors_rate || 0,
        report_json: certificationReport
      })
      .select()
      .single();

    if (auditError) {
      console.error('Warning: Failed to record audit run:', auditError);
    }

    // 5. Log audit trail
    await supabase.from('audit_logs').insert({
      actor_user_id: null,
      event: 'certification_archived',
      action: 'generate',
      function_name: 'generate-certification-archive',
      success: true,
      details_json: {
        score,
        status: certificationReport.status,
        archive_path: filePath,
        audit_run_id: auditRun?.id
      }
    });

    return new Response(
      JSON.stringify({
        success: true,
        message: 'HDS certification archive generated successfully',
        certification: {
          score,
          status: certificationReport.status,
          archive_path: filePath,
          audit_run_id: auditRun?.id,
          timestamp
        }
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (err: any) {
    console.error('❌ Error in generate-certification-archive:', err);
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
