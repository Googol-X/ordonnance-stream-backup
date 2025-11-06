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
    const results: any[] = [];

    // Check if circuit breakers are enabled
    const { data: configData } = await supabase
      .from('system_config')
      .select('config_value')
      .eq('config_key', 'CIRCUIT_BREAKER_ENABLED')
      .maybeSingle();

    if (configData?.config_value !== 'true') {
      return new Response(
        JSON.stringify({ 
          status: 'DISABLED',
          message: 'Circuit breakers are disabled in system configuration'
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 1. Check OCR vendor (5 consecutive failures)
    console.log('Checking OCR vendor circuit breaker...');
    const { data: recentOcrEvents } = await supabase
      .from('pipeline_events')
      .select('status, step, created_at_utc')
      .eq('step', 'ocr_completed')
      .order('created_at_utc', { ascending: false })
      .limit(10);

    let ocrFailureCount = 0;
    if (recentOcrEvents && recentOcrEvents.length > 0) {
      for (const event of recentOcrEvents) {
        if (event.status === 'FAILED') {
          ocrFailureCount++;
        } else {
          break; // Stop counting on first success
        }
      }
    }

    const ocrBreakerTripped = ocrFailureCount >= 5;
    results.push({
      breaker_name: 'ocr_vendor',
      status: ocrBreakerTripped ? 'OPEN' : 'CLOSED',
      failure_count: ocrFailureCount,
      threshold: 5,
      message: ocrBreakerTripped ? 'OCR vendor experiencing consecutive failures' : 'OCR vendor healthy'
    });

    if (ocrBreakerTripped) {
      await supabase.from('circuit_breaker_state').upsert({
        breaker_name: 'ocr_vendor',
        status: 'OPEN',
        failure_count: ocrFailureCount,
        last_failure_at: new Date().toISOString(),
        opened_at: new Date().toISOString()
      }, { onConflict: 'breaker_name' });

      await supabase.from('production_alerts').insert({
        alert_type: 'OCR_FAILURE',
        severity: 'CRITICAL',
        message: `Circuit breaker OPEN: ${ocrFailureCount} consecutive OCR failures detected`,
        metadata_json: { failure_count: ocrFailureCount }
      });
    }

    // 2. Check parsing quality (< 70% on last 50 docs)
    console.log('Checking parsing quality circuit breaker...');
    const { data: recentDocs } = await supabase
      .from('ingestions')
      .select('doc_id, status')
      .order('created_at_utc', { ascending: false })
      .limit(50);

    if (recentDocs && recentDocs.length > 0) {
      let parsingSuccessCount = 0;
      for (const doc of recentDocs) {
        const { data: parsed } = await supabase
          .from('parsed_tests')
          .select('tests_json')
          .eq('doc_id', doc.doc_id)
          .maybeSingle();

        if (parsed && parsed.tests_json && parsed.tests_json.length > 0) {
          parsingSuccessCount++;
        }
      }

      const parsingRate = (parsingSuccessCount / recentDocs.length) * 100;
      const parsingBreakerTripped = parsingRate < 70;

      results.push({
        breaker_name: 'parsing_quality',
        status: parsingBreakerTripped ? 'OPEN' : 'CLOSED',
        parsing_rate: parsingRate.toFixed(1),
        threshold: 70,
        message: parsingBreakerTripped ? 'Parsing quality below threshold' : 'Parsing quality acceptable'
      });

      if (parsingBreakerTripped) {
        await supabase.from('circuit_breaker_state').upsert({
          breaker_name: 'parsing_quality',
          status: 'OPEN',
          failure_count: recentDocs.length - parsingSuccessCount,
          last_failure_at: new Date().toISOString(),
          opened_at: new Date().toISOString(),
          metadata_json: { parsing_rate: parsingRate }
        }, { onConflict: 'breaker_name' });

        await supabase.from('production_alerts').insert({
          alert_type: 'PARSING_DEGRADED',
          severity: 'CRITICAL',
          message: `Circuit breaker OPEN: Parsing rate at ${parsingRate.toFixed(1)}% (threshold: 70%)`,
          metadata_json: { parsing_rate: parsingRate, docs_analyzed: recentDocs.length }
        });
      }
    }

    // 3. Check notification delivery rate
    console.log('Checking notification delivery circuit breaker...');
    const { data: recentNotifs } = await supabase
      .from('notifications_log')
      .select('statut')
      .order('horodatage_utc', { ascending: false })
      .limit(20);

    if (recentNotifs && recentNotifs.length > 0) {
      const failedCount = recentNotifs.filter(n => n.statut === 'FAILED').length;
      const failureRate = (failedCount / recentNotifs.length) * 100;
      const notifBreakerTripped = failureRate > 20;

      results.push({
        breaker_name: 'notification_delivery',
        status: notifBreakerTripped ? 'OPEN' : 'CLOSED',
        failure_rate: failureRate.toFixed(1),
        threshold: 20,
        message: notifBreakerTripped ? 'Notification failure rate too high' : 'Notification delivery healthy'
      });

      if (notifBreakerTripped) {
        await supabase.from('circuit_breaker_state').upsert({
          breaker_name: 'notification_delivery',
          status: 'OPEN',
          failure_count: failedCount,
          last_failure_at: new Date().toISOString(),
          opened_at: new Date().toISOString(),
          metadata_json: { failure_rate: failureRate }
        }, { onConflict: 'breaker_name' });

        await supabase.from('production_alerts').insert({
          alert_type: 'NOTIFICATION_FAILED',
          severity: 'WARNING',
          message: `Circuit breaker OPEN: Notification failure rate at ${failureRate.toFixed(1)}%`,
          metadata_json: { failure_rate: failureRate, notifications_analyzed: recentNotifs.length }
        });
      }
    }

    // 4. Check urgency U1 anomaly (> 20%)
    console.log('Checking urgency anomaly circuit breaker...');
    const { data: recentUrgencies } = await supabase
      .from('rules_outputs')
      .select('urgence_json')
      .order('created_at_utc', { ascending: false })
      .limit(50);

    if (recentUrgencies && recentUrgencies.length > 0) {
      const u1Count = recentUrgencies.filter(r => r.urgence_json?.niveau === 'U1').length;
      const u1Rate = (u1Count / recentUrgencies.length) * 100;
      const urgencyBreakerTripped = u1Rate > 20;

      results.push({
        breaker_name: 'urgency_anomaly',
        status: urgencyBreakerTripped ? 'OPEN' : 'CLOSED',
        u1_rate: u1Rate.toFixed(1),
        threshold: 20,
        message: urgencyBreakerTripped ? 'Abnormal U1 urgency rate detected' : 'Urgency distribution normal'
      });

      if (urgencyBreakerTripped) {
        await supabase.from('circuit_breaker_state').upsert({
          breaker_name: 'urgency_anomaly',
          status: 'OPEN',
          failure_count: u1Count,
          last_failure_at: new Date().toISOString(),
          opened_at: new Date().toISOString(),
          metadata_json: { u1_rate: u1Rate }
        }, { onConflict: 'breaker_name' });

        await supabase.from('production_alerts').insert({
          alert_type: 'URGENCY_ANOMALY',
          severity: 'WARNING',
          message: `Circuit breaker OPEN: U1 urgency rate at ${u1Rate.toFixed(1)}% (threshold: 20%)`,
          metadata_json: { u1_rate: u1Rate, cases_analyzed: recentUrgencies.length }
        });
      }
    }

    const anyBreakerOpen = results.some(r => r.status === 'OPEN');
    const systemStatus = anyBreakerOpen ? 'DEGRADED' : 'HEALTHY';

    return new Response(
      JSON.stringify({
        status: systemStatus,
        runtime_ms: Date.now() - startTime,
        circuit_breakers: results,
        any_breaker_open: anyBreakerOpen
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    );
  } catch (error: any) {
    console.error('Error in circuit-breaker-monitor:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      }
    );
  }
});
