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

    console.log('Starting hourly KPIs snapshot aggregation...');

    // Calculate the hour bucket (current hour rounded down)
    const now = new Date();
    const hourBucket = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      now.getHours(),
      0,
      0,
      0
    );

    // Aggregate last 60 minutes from realtime_kpis_v2
    const { data: kpisData, error: kpisError } = await supabase
      .from('realtime_kpis_v2')
      .select('*')
      .gte('ts_minute', new Date(hourBucket.getTime() - 60 * 60 * 1000).toISOString())
      .lt('ts_minute', hourBucket.toISOString());

    if (kpisError) {
      console.error('Error fetching KPIs data:', kpisError);
      return new Response(
        JSON.stringify({ error: 'Failed to fetch KPIs data', details: kpisError }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!kpisData || kpisData.length === 0) {
      console.log('No data to aggregate for this hour');
      return new Response(
        JSON.stringify({ message: 'No data to aggregate', hour_bucket: hourBucket }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Aggregate the data
    const totalDocs = kpisData.reduce((sum, row) => sum + (row.volume_docs || 0), 0);
    const avgConfidence = kpisData.reduce((sum, row) => sum + (row.avg_confidence_global || 0), 0) / kpisData.length;
    const avgPassRate = kpisData.reduce((sum, row) => sum + (row.pass_rate_pct || 0), 0) / kpisData.length;
    
    // Aggregate urgence distribution
    const urgenceDistribution = kpisData.reduce((acc, row) => {
      const dist = row.repartition_urgence || {};
      acc.U0 += dist.U0 || 0;
      acc.U1 += dist.U1 || 0;
      acc.U2 += dist.U2 || 0;
      acc.U3 += dist.U3 || 0;
      return acc;
    }, { U0: 0, U1: 0, U2: 0, U3: 0 });

    // Aggregate error distribution
    const errorDistribution = kpisData.reduce((acc, row) => {
      const errors = row.error_rate_par_step || {};
      acc.ocr += errors.ocr || 0;
      acc.parsing += errors.parsing || 0;
      acc.rules += errors.rules || 0;
      acc.message += errors.message || 0;
      return acc;
    }, { ocr: 0, parsing: 0, rules: 0, message: 0 });

    // Calculate p95 latency across all minutes
    const latencies = kpisData
      .map(row => row.latency_p95_ms)
      .filter(val => val !== null && val !== undefined)
      .sort((a, b) => a - b);
    const p95Index = Math.floor(latencies.length * 0.95);
    const p95Latency = latencies.length > 0 ? latencies[p95Index] : null;

    const totalNotifSent = kpisData.reduce((sum, row) => sum + (row.notifications_sent || 0), 0);
    const totalNotifFailed = kpisData.reduce((sum, row) => sum + (row.notifications_failed || 0), 0);

    // Create snapshot object (no PII/PHI)
    const snapshotData = {
      hour: hourBucket.toISOString(),
      volume_docs: totalDocs,
      avg_confidence: Math.round(avgConfidence * 1000) / 1000,
      pass_rate: Math.round(avgPassRate * 100) / 100,
      urgence_distribution: urgenceDistribution,
      error_distribution: errorDistribution,
      p95_latency_ms: p95Latency,
      notifications_sent: totalNotifSent,
      notifications_failed: totalNotifFailed,
    };

    console.log('Snapshot data:', snapshotData);

    // Insert into monitoring_snapshots
    const { data: insertData, error: insertError } = await supabase
      .from('monitoring_snapshots')
      .insert({
        snapshot_date: hourBucket.toISOString().split('T')[0],
        hour_bucket: hourBucket.toISOString(),
        kpis_json: snapshotData,
        snapshot_json: snapshotData, // Keep for backward compatibility
      });

    if (insertError) {
      console.error('Error inserting snapshot:', insertError);
      return new Response(
        JSON.stringify({ error: 'Failed to insert snapshot', details: insertError }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log('Hourly snapshot created successfully');

    return new Response(
      JSON.stringify({ 
        success: true,
        hour_bucket: hourBucket,
        snapshot: snapshotData,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error in kpis-snapshot-hourly function:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
