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

    console.log('Starting incident detection...');

    const incidents: any[] = [];
    const timeWindow = new Date(Date.now() - 5 * 60 * 1000).toISOString(); // Last 5 minutes

    // 1. OCR Incident Detection
    // Symptoms: provider 5xx, latency >8s, confidence_global <0.7
    const { data: recentIngestions } = await supabase
      .from('ingestions')
      .select('*')
      .gte('created_at_utc', timeWindow);

    const ocrFailures = recentIngestions?.filter(i => i.status === 'FAILED' && i.error_code?.startsWith('5')) || [];
    const highLatency = recentIngestions?.filter(i => i.runtime_ms && i.runtime_ms > 8000) || [];
    const lowConfidence = recentIngestions?.filter(i => i.confidence_global && i.confidence_global < 0.7) || [];

    if (ocrFailures.length > 0 || highLatency.length > 0 || lowConfidence.length > 0) {
      // Check if incident already exists
      const { data: existingOcrIncident } = await supabase
        .from('incidents')
        .select('incident_id')
        .eq('incident_type', 'OCR')
        .eq('status', 'ACTIVE')
        .limit(1);

      if (!existingOcrIncident || existingOcrIncident.length === 0) {
        incidents.push({
          incident_type: 'OCR',
          severity: ocrFailures.length > 0 ? 'CRITICAL' : 'WARNING',
          status: 'ACTIVE',
          title: 'OCR System Degradation Detected',
          description: `Detected OCR issues: ${ocrFailures.length} failures, ${highLatency.length} high latency, ${lowConfidence.length} low confidence`,
          symptoms_json: {
            failures: ocrFailures.length,
            high_latency_count: highLatency.length,
            low_confidence_count: lowConfidence.length
          },
          metrics_json: {
            avg_latency: recentIngestions?.reduce((sum, i) => sum + (i.runtime_ms || 0), 0) / (recentIngestions?.length || 1),
            avg_confidence: recentIngestions?.reduce((sum, i) => sum + (i.confidence_global || 0), 0) / (recentIngestions?.length || 1)
          }
        });
      }
    }

    // 2. Parsing Incident Detection
    // Symptoms: empty_extraction >10%, low_confidence >20%
    const { data: recentParsing } = await supabase
      .from('parsed_tests')
      .select('*')
      .gte('created_at_utc', timeWindow);

    const emptyParsing = recentParsing?.filter(p => 
      (p.stats_json as any)?.nb_tests_valides === 0
    ) || [];
    const lowConfidenceParsing = recentParsing?.filter(p => 
      (p.stats_json as any)?.nb_low_confidence > (p.stats_json as any)?.nb_tests_valides * 0.2
    ) || [];

    const emptyRate = emptyParsing.length / (recentParsing?.length || 1);
    const lowConfRate = lowConfidenceParsing.length / (recentParsing?.length || 1);

    if (emptyRate > 0.10 || lowConfRate > 0.20) {
      const { data: existingParsingIncident } = await supabase
        .from('incidents')
        .select('incident_id')
        .eq('incident_type', 'PARSING')
        .eq('status', 'ACTIVE')
        .limit(1);

      if (!existingParsingIncident || existingParsingIncident.length === 0) {
        incidents.push({
          incident_type: 'PARSING',
          severity: emptyRate > 0.10 ? 'CRITICAL' : 'WARNING',
          status: 'ACTIVE',
          title: 'Parsing Quality Degradation',
          description: `Empty extraction rate: ${(emptyRate * 100).toFixed(2)}%, Low confidence rate: ${(lowConfRate * 100).toFixed(2)}%`,
          symptoms_json: {
            empty_count: emptyParsing.length,
            low_confidence_count: lowConfidenceParsing.length,
            total_parsed: recentParsing?.length || 0
          },
          metrics_json: {
            empty_rate: emptyRate,
            low_confidence_rate: lowConfRate
          }
        });
      }
    }

    // 3. Notifications Incident Detection
    // Symptoms: failed >5%
    const { data: recentNotifications } = await supabase
      .from('notifications_log')
      .select('*')
      .gte('horodatage_utc', timeWindow);

    const failedNotifications = recentNotifications?.filter(n => n.statut === 'FAILED') || [];
    const notifFailRate = failedNotifications.length / (recentNotifications?.length || 1);

    if (notifFailRate > 0.05) {
      const { data: existingNotifIncident } = await supabase
        .from('incidents')
        .select('incident_id')
        .eq('incident_type', 'NOTIFICATIONS')
        .eq('status', 'ACTIVE')
        .limit(1);

      if (!existingNotifIncident || existingNotifIncident.length === 0) {
        incidents.push({
          incident_type: 'NOTIFICATIONS',
          severity: 'CRITICAL',
          status: 'ACTIVE',
          title: 'Notification Delivery Failure',
          description: `Notification failure rate: ${(notifFailRate * 100).toFixed(2)}% (${failedNotifications.length}/${recentNotifications?.length || 0})`,
          symptoms_json: {
            failed_count: failedNotifications.length,
            total_sent: recentNotifications?.length || 0
          },
          metrics_json: {
            failure_rate: notifFailRate
          }
        });
      }
    }

    // 4. RGPD Incident Detection
    // Symptoms: purge non exécutée (checking last 24h)
    const { data: recentPurges } = await supabase
      .from('pipeline_events')
      .select('*')
      .eq('step', 'purge_completed')
      .gte('created_at_utc', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());

    if (!recentPurges || recentPurges.length === 0) {
      const { data: existingRgpdIncident } = await supabase
        .from('incidents')
        .select('incident_id')
        .eq('incident_type', 'RGPD')
        .eq('status', 'ACTIVE')
        .limit(1);

      if (!existingRgpdIncident || existingRgpdIncident.length === 0) {
        incidents.push({
          incident_type: 'RGPD',
          severity: 'WARNING',
          status: 'ACTIVE',
          title: 'RGPD Purge Not Executed',
          description: 'No purge completed in the last 24 hours',
          symptoms_json: {
            last_purge_hours_ago: 24
          },
          metrics_json: {}
        });
      }
    }

    // Insert new incidents
    if (incidents.length > 0) {
      const { data: insertedIncidents, error: insertError } = await supabase
        .from('incidents')
        .insert(incidents)
        .select();

      if (insertError) throw insertError;

      console.log(`Created ${insertedIncidents?.length || 0} new incidents`);
    }

    console.log('Incident detection completed');

    return new Response(
      JSON.stringify({
        success: true,
        incidents_detected: incidents.length,
        timestamp: new Date().toISOString()
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error in incident detection:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
