import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";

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

    console.log('Starting hourly KPIs snapshot...');

    // Get aggregated KPIs for the last hour
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const now = new Date().toISOString();

    // Fetch data from last hour
    const { data: ingestions, error: ingError } = await supabase
      .from('ingestions')
      .select('doc_id, confidence_global, created_at_utc')
      .gte('created_at_utc', oneHourAgo)
      .lte('created_at_utc', now);

    if (ingError) {
      console.error('Error fetching ingestions:', ingError);
      throw ingError;
    }

    const { data: pipelineEvents, error: peError } = await supabase
      .from('pipeline_events')
      .select('doc_id, step, status, runtime_ms')
      .gte('created_at_utc', oneHourAgo)
      .lte('created_at_utc', now);

    if (peError) {
      console.error('Error fetching pipeline events:', peError);
      throw peError;
    }

    const { data: rulesOutputs, error: roError } = await supabase
      .from('rules_outputs')
      .select('doc_id, urgence_json')
      .gte('created_at_utc', oneHourAgo)
      .lte('created_at_utc', now);

    if (roError) {
      console.error('Error fetching rules outputs:', roError);
      throw roError;
    }

    const { data: notifications, error: notifError } = await supabase
      .from('notifications_log')
      .select('notification_id, statut')
      .gte('horodatage_utc', oneHourAgo)
      .lte('horodatage_utc', now);

    if (notifError) {
      console.error('Error fetching notifications:', notifError);
      throw notifError;
    }

    // Calculate aggregated metrics
    const volumeDocs = new Set(ingestions?.map(i => i.doc_id) || []).size;
    const avgConf = ingestions && ingestions.length > 0
      ? ingestions.reduce((sum, i) => sum + (i.confidence_global || 0), 0) / ingestions.length
      : 0;

    const successCount = new Set(
      pipelineEvents?.filter(pe => pe.step === 'pipeline_complete' && pe.status === 'SUCCESS')
        .map(pe => pe.doc_id) || []
    ).size;
    const passRate = volumeDocs > 0 ? (successCount / volumeDocs) * 100 : 0;

    // Urgency distribution
    const urgencyCounts = { U0: 0, U1: 0, U2: 0, U3: 0 };
    rulesOutputs?.forEach(ro => {
      const niveau = ro.urgence_json?.niveau || 'U0';
      if (niveau in urgencyCounts) {
        urgencyCounts[niveau as keyof typeof urgencyCounts]++;
      }
    });

    // Error distribution by step
    const errorDist: Record<string, number> = {
      ocr: 0,
      parsing: 0,
      rules: 0,
      message: 0,
    };
    pipelineEvents?.forEach(pe => {
      if (pe.status === 'ERROR' && pe.step in errorDist) {
        errorDist[pe.step]++;
      }
    });

    // P95 latency
    const runtimes = pipelineEvents
      ?.filter(pe => pe.runtime_ms != null)
      .map(pe => pe.runtime_ms)
      .sort((a, b) => a! - b!) || [];
    const p95Index = Math.floor(runtimes.length * 0.95);
    const p95Latency = runtimes.length > 0 ? runtimes[p95Index] || 0 : 0;

    // Notification stats
    const notifSent = notifications?.filter(n => n.statut === 'SENT').length || 0;
    const notifFailed = notifications?.filter(n => n.statut === 'FAILED').length || 0;

    // Create snapshot
    const snapshotData = {
      hour_bucket: new Date().toISOString(),
      snapshot_date: new Date().toISOString().split('T')[0],
      kpis_json: {
        hour: new Date().getHours(),
        volume_docs: volumeDocs,
        avg_confidence: Math.round(avgConf * 1000) / 1000,
        pass_rate: Math.round(passRate * 100) / 100,
        urgence_distribution: urgencyCounts,
        error_distribution: errorDist,
        p95_latency_ms: Math.round(p95Latency),
        notifications_sent: notifSent,
        notifications_failed: notifFailed,
      },
      snapshot_json: {
        hour: new Date().getHours(),
        volume_docs: volumeDocs,
        avg_confidence: Math.round(avgConf * 1000) / 1000,
        pass_rate: Math.round(passRate * 100) / 100,
        urgence_distribution: urgencyCounts,
        error_distribution: errorDist,
        p95_latency_ms: Math.round(p95Latency),
        notifications_sent: notifSent,
        notifications_failed: notifFailed,
      },
    };

    const { data: snapshot, error: snapError } = await supabase
      .from('monitoring_snapshots')
      .insert(snapshotData)
      .select()
      .single();

    if (snapError) {
      console.error('Error creating snapshot:', snapError);
      throw snapError;
    }

    console.log('Hourly snapshot created successfully:', snapshot.snapshot_id);

    return new Response(
      JSON.stringify({
        success: true,
        snapshot_id: snapshot.snapshot_id,
        metrics: snapshotData.kpis_json,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error in kpis-snapshot-hourly:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
