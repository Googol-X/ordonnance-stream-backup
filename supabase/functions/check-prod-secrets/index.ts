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

    const { target_environment } = await req.json();
    const targetEnv = target_environment || 'PRODUCTION';

    const checks: any[] = [];
    let allValid = true;

    // Required secrets for PRODUCTION
    const requiredSecrets = [
      { name: 'RESEND_API_KEY', critical: true, description: 'Resend API key for email notifications' },
      { name: 'RESEND_FROM', critical: true, description: 'Validated sender email domain' },
      { name: 'ANONYMIZATION_PEPPER', critical: true, description: 'Pepper for data anonymization' },
      { name: 'RETENTION_DAYS', critical: false, description: 'Data retention period' },
      { name: 'NOTIF_DRY_RUN', critical: false, description: 'Notification dry run mode' }
    ];

    console.log(`Checking secrets for ${targetEnv} environment...`);

    for (const secret of requiredSecrets) {
      const value = Deno.env.get(secret.name);
      const isValid = value !== undefined && value !== '';

      if (!isValid && secret.critical) {
        allValid = false;
      }

      checks.push({
        secret_name: secret.name,
        is_valid: isValid,
        is_critical: secret.critical,
        description: secret.description,
        status: isValid ? 'OK' : (secret.critical ? 'MISSING_CRITICAL' : 'MISSING')
      });
    }

    // Special checks for PRODUCTION environment
    if (targetEnv === 'PRODUCTION') {
      // Check NOTIF_DRY_RUN must be false
      const notifDryRun = Deno.env.get('NOTIF_DRY_RUN');
      if (notifDryRun === 'true' || notifDryRun === '1') {
        checks.push({
          secret_name: 'NOTIF_DRY_RUN',
          is_valid: false,
          is_critical: true,
          description: 'Must be false in PRODUCTION',
          status: 'INVALID_FOR_PROD',
          current_value: notifDryRun
        });
        allValid = false;
      }

      // Check RESEND_FROM is a proper domain (not sandbox)
      const resendFrom = Deno.env.get('RESEND_FROM');
      if (resendFrom && resendFrom.includes('resend.dev')) {
        checks.push({
          secret_name: 'RESEND_FROM',
          is_valid: false,
          is_critical: true,
          description: 'Must use validated domain, not resend.dev',
          status: 'SANDBOX_DOMAIN',
          current_value: resendFrom
        });
        allValid = false;
      }
    }

    const status = allValid ? 'VALID' : 'INVALID';
    const criticalIssues = checks.filter(c => !c.is_valid && c.is_critical).length;

    // Log check result
    await supabase.from('pipeline_events').insert({
      doc_id: 'system',
      step: 'secrets_validation',
      status: status === 'VALID' ? 'SUCCESS' : 'WARNING',
      payload_json: {
        target_environment: targetEnv,
        total_checks: checks.length,
        critical_issues: criticalIssues,
        all_valid: allValid
      }
    });

    return new Response(
      JSON.stringify({
        status,
        target_environment: targetEnv,
        all_valid: allValid,
        critical_issues: criticalIssues,
        checks,
        can_switch_to_prod: allValid && targetEnv === 'PRODUCTION'
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    );
  } catch (error: any) {
    console.error('Error in check-prod-secrets:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      }
    );
  }
});
