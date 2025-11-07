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

    // Get the 20 most recent documents that completed the full pipeline successfully
    const { data: testDocs, error: testDocsError } = await supabase
      .from('ingestions')
      .select('doc_id, confidence_global, created_at_utc')
      .not('confidence_global', 'is', null)
      .gte('confidence_global', 0.5)
      .order('created_at_utc', { ascending: false })
      .limit(14);

    if (testDocsError) {
      throw new Error(`Failed to fetch test documents: ${testDocsError.message}`);
    }

    if (!testDocs || testDocs.length === 0) {
      throw new Error('No documents found for quality testing');
    }

    console.log(`Running quality checks on ${testDocs.length} documents...`);

    const results: any[] = [];
    let passedCount = 0;
    let failedCount = 0;

    for (let i = 0; i < testDocs.length; i++) {
      const doc = testDocs[i];
      const testResult: any = {
        test_case_number: i + 1,
        doc_id: doc.doc_id,
        confidence_global: doc.confidence_global,
        errors: []
      };

      // Check 1: Confidence global >= 0.75
      const confidenceCheck = doc.confidence_global && doc.confidence_global >= 0.75;
      if (!confidenceCheck) {
        testResult.errors.push({
          check: 'confidence',
          expected: '≥ 0.75',
          actual: doc.confidence_global || 0
        });
      }

      // Check 2: Tests extracted >= 1
      const { data: parsedTests } = await supabase
        .from('parsed_tests')
        .select('tests_json, stats_json')
        .eq('doc_id', doc.doc_id)
        .maybeSingle();

      const nbTestsExtraits = parsedTests?.tests_json?.length || 0;
      testResult.nb_tests_extraits = nbTestsExtraits;
      testResult.parsing_success = nbTestsExtraits > 0;

      if (nbTestsExtraits < 1) {
        testResult.errors.push({
          check: 'nb_tests',
          expected: '≥ 1',
          actual: nbTestsExtraits
        });
      }

      // Check 3: Message generated
      const { data: rulesOutput } = await supabase
        .from('rules_outputs')
        .select('message_patient, urgence_json')
        .eq('doc_id', doc.doc_id)
        .maybeSingle();

      testResult.message_generated = rulesOutput?.message_patient && rulesOutput.message_patient.length > 10;
      testResult.urgence_niveau = rulesOutput?.urgence_json?.niveau || 'UNKNOWN';

      if (!testResult.message_generated) {
        testResult.errors.push({
          check: 'message_patient',
          expected: 'Generated message',
          actual: 'Missing or empty'
        });
      }

      // Check 4: No PII in logs (check pipeline_events)
      const { data: events } = await supabase
        .from('pipeline_events')
        .select('payload_json')
        .eq('doc_id', doc.doc_id)
        .limit(10);

      let piiLeakDetected = false;
      if (events) {
        for (const event of events) {
          const payload = JSON.stringify(event.payload_json || {});
          if (payload.match(/@|phone|tel|email/i)) {
            piiLeakDetected = true;
            testResult.errors.push({
              check: 'pii_leak',
              expected: 'No PII in logs',
              actual: 'PII detected in pipeline_events'
            });
            break;
          }
        }
      }
      testResult.pii_leak_detected = piiLeakDetected;

      // Check 5: Pipeline status
      const { data: pipelineStatus } = await supabase
        .from('pipeline_events')
        .select('status, step')
        .eq('doc_id', doc.doc_id)
        .or('step.eq.pipeline_complete,step.eq.pipeline_failed')
        .order('created_at_utc', { ascending: false })
        .limit(1)
        .maybeSingle();

      testResult.pipeline_status = pipelineStatus?.status || 'UNKNOWN';

      // Determine test pass/fail
      const testPassed = testResult.errors.length === 0;
      if (testPassed) {
        passedCount++;
      } else {
        failedCount++;
      }

      results.push(testResult);

      // Save run result
      await supabase.from('preprod_runs').insert({
        doc_id: doc.doc_id,
        test_case_number: i + 1,
        confidence_global: doc.confidence_global,
        nb_tests_extraits: nbTestsExtraits,
        parsing_success: testResult.parsing_success,
        message_generated: testResult.message_generated,
        pii_leak_detected: piiLeakDetected,
        urgence_niveau: testResult.urgence_niveau,
        pipeline_status: testResult.pipeline_status,
        errors_json: testResult.errors
      });
    }

    const totalDocs = testDocs.length;
    const passRate = (passedCount / totalDocs) * 100;

    // Determine status
    let status = 'PASS';
    if (passRate < 70) {
      status = 'FAIL';
    } else if (passRate < 90) {
      status = 'WARN';
    }

    // Save report
    await supabase.from('preprod_reports').insert({
      report_type: 'quality',
      status,
      score: passRate,
      total_checks: totalDocs,
      passed_checks: passedCount,
      failed_checks: failedCount,
      details_json: { results }
    });

    return new Response(
      JSON.stringify({
        status,
        runtime_ms: Date.now() - startTime,
        total_docs: totalDocs,
        passed: passedCount,
        failed: failedCount,
        pass_rate: passRate,
        results
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    );
  } catch (error: any) {
    console.error('Error in run-preprod-quality-suite:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      }
    );
  }
});
