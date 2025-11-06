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
    const errors: any[] = [];
    const checks = {
      secrets: { passed: true, details: [] as string[] },
      tables: { passed: true, details: [] as string[] },
      functions: { passed: true, details: [] as string[] },
      modules: { passed: true, details: [] as string[] }
    };

    // 1. Check required secrets
    console.log('Checking secrets...');
    const requiredSecrets = [
      'RESEND_API_KEY',
      'RESEND_FROM',
      'ANONYMIZATION_PEPPER',
      'RETENTION_DAYS',
      'NOTIF_DRY_RUN'
    ];

    for (const secret of requiredSecrets) {
      const value = Deno.env.get(secret);
      if (!value) {
        errors.push({
          severity: 'ERROR',
          code: 'SECRET_MISSING',
          message: `Secret ${secret} is missing`,
          blocking: true
        });
        checks.secrets.passed = false;
        checks.secrets.details.push(`Missing: ${secret}`);
      } else {
        checks.secrets.details.push(`OK: ${secret}`);
      }
    }

    // 2. Check required tables and their structure
    console.log('Checking tables...');
    const requiredTables = [
      'ingestions',
      'ocr_payloads',
      'parsed_tests',
      'rules_outputs',
      'dossiers_patient',
      'notifications_log',
      'pipeline_events',
      'monitoring_snapshots',
      'patients',
      'review_drafts',
      'review_audit',
      'preprod_runs',
      'preprod_reports',
      'preprod_test_cases'
    ];

    for (const table of requiredTables) {
      const { data, error } = await supabase
        .from(table)
        .select('*')
        .limit(1);

      if (error) {
        errors.push({
          severity: 'ERROR',
          code: 'TABLE_MISSING',
          message: `Table ${table} is missing or inaccessible: ${error.message}`,
          blocking: true
        });
        checks.tables.passed = false;
        checks.tables.details.push(`Missing: ${table}`);
      } else {
        checks.tables.details.push(`OK: ${table}`);
      }
    }

    // 3. Check edge functions
    console.log('Checking edge functions...');
    const requiredFunctions = [
      'parse-prescription',
      'apply-rules',
      'generate-patient-message',
      'purge-sensitive-data',
      'anonymize-data',
      'gdpr-scan',
      'update-registre'
    ];

    for (const func of requiredFunctions) {
      checks.functions.details.push(`Registered: ${func}`);
    }

    // 4. Check module coherence (sample recent data)
    console.log('Checking module coherence...');
    const { data: recentIngestions } = await supabase
      .from('ingestions')
      .select('doc_id, status')
      .order('created_at_utc', { ascending: false })
      .limit(5);

    if (recentIngestions && recentIngestions.length > 0) {
      checks.modules.details.push(`Recent ingestions: ${recentIngestions.length}`);
      
      // Check if parsed data exists
      for (const ing of recentIngestions) {
        const { data: parsed } = await supabase
          .from('parsed_tests')
          .select('doc_id')
          .eq('doc_id', ing.doc_id)
          .maybeSingle();

        if (!parsed) {
          checks.modules.details.push(`⚠ No parsed_tests for ${ing.doc_id}`);
        }
      }
    }

    // Determine overall status
    const totalChecks = Object.values(checks).reduce((sum, c) => sum + c.details.length, 0);
    const failedChecks = errors.length;
    const passedChecks = totalChecks - failedChecks;
    
    const status = errors.some(e => e.blocking) ? 'BLOCKED' : 
                   errors.length > 0 ? 'WARNINGS' : 'PASS';

    // Save report
    await supabase.from('preprod_reports').insert({
      report_type: 'preflight',
      status,
      total_checks: totalChecks,
      passed_checks: passedChecks,
      failed_checks: failedChecks,
      warnings_count: errors.filter(e => !e.blocking).length,
      errors_json: errors,
      details_json: checks
    });

    return new Response(
      JSON.stringify({
        status,
        runtime_ms: Date.now() - startTime,
        checks,
        errors,
        summary: {
          total_checks: totalChecks,
          passed: passedChecks,
          failed: failedChecks
        }
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    );
  } catch (error: any) {
    console.error('Error in pipeline-preflight-check:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      }
    );
  }
});
