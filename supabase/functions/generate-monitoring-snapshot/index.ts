import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    console.log("[monitoring-snapshot] Génération du snapshot quotidien");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const today = new Date().toISOString().split('T')[0];
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 1);
    const endDate = new Date();

    // Appeler la fonction calculate_kpis
    const { data: kpisData, error: kpisError } = await supabase.rpc('calculate_kpis', {
      start_date: startDate.toISOString(),
      end_date: endDate.toISOString()
    });

    if (kpisError) {
      throw new Error(`Erreur calcul KPI: ${kpisError.message}`);
    }

    // Enrichir avec des données additionnelles
    const snapshot = {
      date: today,
      kpis: kpisData,
      metadata: {
        generated_at: new Date().toISOString(),
        period_start: startDate.toISOString(),
        period_end: endDate.toISOString()
      }
    };

    // Sauvegarder le snapshot
    const { error: insertError } = await supabase
      .from("monitoring_snapshots")
      .upsert({
        snapshot_date: today,
        snapshot_json: snapshot
      }, { onConflict: "snapshot_date" });

    if (insertError) {
      throw new Error(`Erreur sauvegarde snapshot: ${insertError.message}`);
    }

    console.log(`[monitoring-snapshot] Snapshot ${today} généré avec succès`);

    // Générer des alertes si nécessaire
    const alerts = [];

    // Alerte 1: OCR confidence faible
    const avgConf = kpisData?.ocr_quality?.avg_confidence || 0;
    if (avgConf < 0.85 && avgConf > 0) {
      alerts.push({
        alert_type: "low_confidence_spike",
        severity: avgConf < 0.75 ? "critical" : "warning",
        message: `Confiance OCR moyenne faible: ${(avgConf * 100).toFixed(1)}%`,
        metadata: { avg_confidence: avgConf, threshold: 0.85 }
      });
    }

    // Alerte 2: Taux EMPTY élevé
    const emptyPct = kpisData?.parsing_quality?.empty_pct || 0;
    if (emptyPct > 5) {
      alerts.push({
        alert_type: "parsing_recurring_errors",
        severity: emptyPct > 10 ? "critical" : "warning",
        message: `Taux d'extraction vide élevé: ${emptyPct}%`,
        metadata: { empty_pct: emptyPct, threshold: 5 }
      });
    }

    // Alerte 3: Pipeline lent
    const p95Runtime = kpisData?.pipeline_performance?.p95_runtime_ms || 0;
    if (p95Runtime > 12000) {
      alerts.push({
        alert_type: "slow_processing",
        severity: "warning",
        message: `Latence P95 élevée: ${(p95Runtime / 1000).toFixed(1)}s`,
        metadata: { p95_runtime_ms: p95Runtime, threshold: 12000 }
      });
    }

    // Insérer les alertes
    if (alerts.length > 0) {
      await supabase.from("system_alerts").insert(alerts);
      console.log(`[monitoring-snapshot] ${alerts.length} alertes générées`);
    }

    return new Response(
      JSON.stringify({
        success: true,
        snapshot_date: today,
        alerts_generated: alerts.length,
        kpis: kpisData
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200
      }
    );

  } catch (error) {
    console.error("[monitoring-snapshot] Erreur:", error);
    
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : "Erreur inconnue"
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500
      }
    );
  }
});
