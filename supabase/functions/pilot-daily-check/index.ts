// ============================================
// PILOT DAILY CHECK - CALCUL KPIs JOURNALIERS
// ============================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface DailyKPIs {
  docs_processed: number;
  pass_rate: number;
  avg_confidence: number;
  consignes_count_avg: number;
  latency_p95_ms: number;
  latency_avg_ms: number;
  no_pii_in_logs: boolean;
  urgence_match_rate: number | null;
  oracle_accuracy_tests: number | null;
  oracle_accuracy_consignes: number | null;
  channel_stats: Record<string, any>;
  anomalies: Array<any>;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const { run_id, target_date } = await req.json();

    if (!run_id) {
      return new Response(
        JSON.stringify({ error: "run_id requis" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const date = target_date || new Date().toISOString().split("T")[0];

    console.log(`[PILOT-DAILY-CHECK] run_id=${run_id}, date=${date}`);

    // Récupérer le run
    const { data: run, error: runError } = await supabase
      .from("pilot_shadow_runs")
      .select("*")
      .eq("run_id", run_id)
      .single();

    if (runError || !run) {
      return new Response(
        JSON.stringify({ error: "Run non trouvé", details: runError }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const docsProcessing = run.docs_processing || [];
    const docsToday = docsProcessing.filter((d: any) => 
      d.created_at?.startsWith(date) || d.finished_at?.startsWith(date)
    );

    // Calcul KPIs
    const kpis: DailyKPIs = {
      docs_processed: docsToday.length,
      pass_rate: 0,
      avg_confidence: 0,
      consignes_count_avg: 0,
      latency_p95_ms: 0,
      latency_avg_ms: 0,
      no_pii_in_logs: true,
      urgence_match_rate: null,
      oracle_accuracy_tests: null,
      oracle_accuracy_consignes: null,
      channel_stats: {},
      anomalies: [],
    };

    if (docsToday.length > 0) {
      const passed = docsToday.filter((d: any) => d.status === "DONE").length;
      kpis.pass_rate = parseFloat(((passed / docsToday.length) * 100).toFixed(2));

      const confidences = docsToday
        .map((d: any) => d.confidence_global)
        .filter((c: any) => c != null);
      if (confidences.length > 0) {
        kpis.avg_confidence = parseFloat(
          (confidences.reduce((a: number, b: number) => a + b, 0) / confidences.length).toFixed(3)
        );
      }

      const consignesCounts = docsToday
        .map((d: any) => d.consignes_count)
        .filter((c: any) => c != null);
      if (consignesCounts.length > 0) {
        kpis.consignes_count_avg = parseFloat(
          (consignesCounts.reduce((a: number, b: number) => a + b, 0) / consignesCounts.length).toFixed(2)
        );
      }

      const latencies = docsToday
        .map((d: any) => d.latency_ms)
        .filter((l: any) => l != null);
      if (latencies.length > 0) {
        latencies.sort((a: number, b: number) => a - b);
        const p95Index = Math.floor(latencies.length * 0.95);
        kpis.latency_p95_ms = latencies[p95Index] || latencies[latencies.length - 1];
        kpis.latency_avg_ms = Math.round(
          latencies.reduce((a: number, b: number) => a + b, 0) / latencies.length
        );
      }

      // Stats par canal
      const channels = [...new Set(docsToday.map((d: any) => d.channel))];
      for (const channel of channels) {
        const channelDocs = docsToday.filter((d: any) => d.channel === channel);
        const channelKey = String(channel || "unknown");
        kpis.channel_stats[channelKey] = {
          count: channelDocs.length,
          pass_rate: parseFloat(
            ((channelDocs.filter((d: any) => d.status === "DONE").length / channelDocs.length) * 100).toFixed(2)
          ),
        };
      }

      // Anomalies
      docsToday.forEach((doc: any) => {
        if (doc.status === "FAILED") {
          kpis.anomalies.push({
            doc_id: doc.doc_id,
            type: "FAILED",
            detail: doc.error_message || "Pipeline échoué",
            action: "review",
            statut: "open",
          });
        }
        if (doc.confidence_global != null && doc.confidence_global < 0.8) {
          kpis.anomalies.push({
            doc_id: doc.doc_id,
            type: "LOW_CONFIDENCE",
            detail: `Confidence ${doc.confidence_global.toFixed(2)}`,
            action: "review",
            statut: "open",
          });
        }
      });
    }

    // Vérifier PII dans les logs
    const { data: piiEvents } = await supabase
      .from("pipeline_events")
      .select("doc_id, _sanitized, _redactions")
      .in("doc_id", docsToday.map((d: any) => d.doc_id))
      .gte("created_at_utc", `${date}T00:00:00Z`)
      .lt("created_at_utc", `${date}T23:59:59Z`);

    if (piiEvents && piiEvents.length > 0) {
      const unsanitized = piiEvents.filter((e: any) => e._sanitized === false);
      kpis.no_pii_in_logs = unsanitized.length === 0;
    }

    // Comparaison avec oracles si disponibles
    const docIds = docsToday.map((d: any) => d.doc_id);
    const { data: oracles } = await supabase
      .from("pilot_oracles")
      .select("*")
      .in("doc_id", docIds);

    if (oracles && oracles.length > 0) {
      let testsMatch = 0;
      let testsTotal = 0;
      let consignesMatch = 0;
      let consignesTotal = 0;
      let urgenceMatch = 0;
      let urgenceTotal = 0;

      for (const oracle of oracles) {
        const doc = docsToday.find((d: any) => d.doc_id === oracle.doc_id);
        if (!doc) continue;

        // Tests
        const expectedTests = oracle.expected_tests || [];
        const actualTests = doc.tests_extracted || [];
        testsTotal += expectedTests.length;
        testsMatch += expectedTests.filter((t: string) =>
          actualTests.some((a: any) => a.test_key === t || a.canonical_name === t)
        ).length;

        // Consignes
        const expectedConsignes = oracle.expected_consignes || [];
        const actualConsignes = doc.consignes || [];
        consignesTotal += expectedConsignes.length;
        consignesMatch += expectedConsignes.filter((c: string) =>
          actualConsignes.includes(c)
        ).length;

        // Urgence
        if (oracle.expected_urgence) {
          urgenceTotal++;
          if (doc.urgence_niveau === oracle.expected_urgence) {
            urgenceMatch++;
          }
        }
      }

      kpis.oracle_accuracy_tests = testsTotal > 0
        ? parseFloat(((testsMatch / testsTotal) * 100).toFixed(2))
        : null;
      kpis.oracle_accuracy_consignes = consignesTotal > 0
        ? parseFloat(((consignesMatch / consignesTotal) * 100).toFixed(2))
        : null;
      kpis.urgence_match_rate = urgenceTotal > 0
        ? parseFloat(((urgenceMatch / urgenceTotal) * 100).toFixed(2))
        : null;
    }

    // Insérer snapshot quotidien
    const { error: insertError } = await supabase
      .from("pilot_kpis_daily")
      .insert({
        run_id,
        snapshot_date: date,
        docs_processed: kpis.docs_processed,
        pass_rate: kpis.pass_rate,
        avg_confidence: kpis.avg_confidence,
        consignes_count_avg: kpis.consignes_count_avg,
        latency_p95_ms: kpis.latency_p95_ms,
        latency_avg_ms: kpis.latency_avg_ms,
        no_pii_in_logs: kpis.no_pii_in_logs,
        urgence_match_rate: kpis.urgence_match_rate,
        oracle_accuracy_tests: kpis.oracle_accuracy_tests,
        oracle_accuracy_consignes: kpis.oracle_accuracy_consignes,
        channel_stats: kpis.channel_stats,
        anomalies: kpis.anomalies,
        metadata: { computed_at: new Date().toISOString() },
      });

    if (insertError) {
      console.error("[PILOT-DAILY-CHECK] Erreur insertion:", insertError);
      return new Response(
        JSON.stringify({ error: "Erreur insertion KPIs", details: insertError }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`[PILOT-DAILY-CHECK] ✅ Snapshot créé: ${kpis.docs_processed} docs`);

    return new Response(
      JSON.stringify({ success: true, kpis, date }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("[PILOT-DAILY-CHECK] Exception:", error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    return new Response(
      JSON.stringify({ error: "Erreur serveur", details: errorMessage }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
