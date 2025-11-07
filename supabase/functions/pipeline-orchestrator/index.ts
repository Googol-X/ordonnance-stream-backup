import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { sanitizeForLog } from "../_shared/sanitize-pii.ts";

const ENV = Deno.env.get('ENVIRONMENT') || 'PREPROD';

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Helper function to update realtime status
async function updateRealtimeStatus(
  supabase: any,
  doc_id: string,
  status: string,
  step: string,
  extras: Record<string, any> = {}
) {
  await supabase.from("realtime_ingestions")
    .update({
      status,
      step,
      updated_at_utc: new Date().toISOString(),
      ...extras
    })
    .eq("doc_id", doc_id);
}

// Logger d'événements pipeline (avec sanitization PII centralisée)
async function logPipelineEvent(
  supabase: any,
  doc_id: string,
  step: string,
  status: string,
  runtime_ms: number | null,
  payload: any = {},
  error_message: string | null = null,
  severity: string | null = null
) {
  // Sanitize payload with environment-aware logging
  const payloadResult = await sanitizeForLog(payload, ENV, { hashPII: false, maxLen: 2000 });
  const errorResult = error_message 
    ? await sanitizeForLog(error_message, ENV, { hashPII: false, maxLen: 1000 })
    : { sanitized: null, redactions: 0 };

  const totalRedactions = payloadResult.redactions + errorResult.redactions;

  await supabase.from("pipeline_events").insert({
    doc_id,
    step,
    status,
    severity,
    payload_json: {
      ...payloadResult.sanitized,
      _pii_redactions: totalRedactions,
      _sanitized_at: new Date().toISOString(),
      _env: ENV
    },
    runtime_ms,
    error_message: errorResult.sanitized
  });
  
  console.log(`[pipeline] ${doc_id} - ${step}: ${status} (${runtime_ms}ms, ${totalRedactions} redactions)`);
}

// Créer une alerte système
async function createAlert(
  supabase: any,
  alert_type: string,
  severity: string,
  message: string,
  doc_id: string | null = null,
  metadata: any = {}
) {
  await supabase.from("system_alerts").insert({
    alert_type,
    doc_id,
    severity,
    message,
    metadata
  });
  
  console.log(`[alert] ${severity.toUpperCase()}: ${alert_type} - ${message}`);
}

// Vérifier les alertes basées sur les règles
async function checkAlertRules(
  supabase: any,
  doc_id: string,
  step: string,
  runtime_ms: number,
  payload: any
) {
  // Règle 1: OCR trop lent
  if (step === "parsing" && runtime_ms > 8000) {
    await createAlert(
      supabase,
      "slow_processing",
      "warning",
      `OCR processing time exceeded 8s (${runtime_ms}ms)`,
      doc_id,
      { runtime_ms, step }
    );
  }

  // Règle 2: Confiance OCR faible
  if (payload.confidence_global !== undefined && payload.confidence_global < 0.85) {
    await createAlert(
      supabase,
      "low_confidence_spike",
      "warning",
      `Low OCR confidence detected: ${(payload.confidence_global * 100).toFixed(1)}%`,
      doc_id,
      { confidence_global: payload.confidence_global }
    );
  }

  // Règle 3: Extraction vide
  if (step === "parsing" && payload.nb_tests_extraits === 0) {
    await createAlert(
      supabase,
      "parsing_recurring_errors",
      "warning",
      "No tests extracted from document",
      doc_id,
      { nb_tests_extraits: 0 }
    );
  }

  // Règle 4: Urgence critique
  if (step === "rules" && payload.urgence_niveau === "U1") {
    await createAlert(
      supabase,
      "critical_urgency",
      "critical",
      `Critical urgency detected: ${payload.urgence_reason || "Unknown"}`,
      doc_id,
      { urgence_niveau: "U1" }
    );
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const pipelineStartTime = Date.now();
  let currentDocId = "";

  try {
    const { doc_id } = await req.json();
    
    if (!doc_id) {
      throw new Error("doc_id est requis");
    }

    currentDocId = doc_id;
    console.log(`[pipeline] Démarrage du pipeline pour ${doc_id}`);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Log du début du pipeline
    await logPipelineEvent(supabase, doc_id, "ingestion", "STARTED", null);
    await updateRealtimeStatus(supabase, doc_id, "RUNNING", "ingestion");

    // === ÉTAPE 1: PARSING (OCR déjà fait lors de l'ingestion) ===
    let stepStartTime = Date.now();
    
    try {
      const parseResponse = await fetch(
        `${supabaseUrl}/functions/v1/parse-prescription`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${supabaseKey}`
          },
          body: JSON.stringify({ doc_id })
        }
      );

      if (!parseResponse.ok) {
        throw new Error(`Parsing failed: ${parseResponse.statusText}`);
      }

      const parseData = await parseResponse.json();
      const parseRuntime = Date.now() - stepStartTime;

      await logPipelineEvent(
        supabase,
        doc_id,
        "parsing",
        "SUCCESS",
        parseRuntime,
        {
          nb_tests_extraits: parseData.nb_tests_extraits,
          stats: parseData.stats
        }
      );

      await updateRealtimeStatus(supabase, doc_id, "RUNNING", "parsing", {
        runtime_ms: parseRuntime,
      });

      await checkAlertRules(supabase, doc_id, "parsing", parseRuntime, {
        nb_tests_extraits: parseData.nb_tests_extraits
      });

      // Si aucun test extrait, warning mais on continue
      if (parseData.nb_tests_extraits === 0) {
        await logPipelineEvent(
          supabase,
          doc_id,
          "parsing",
          "WARNING",
          parseRuntime,
          { message: "Aucun test extrait" },
          null,
          "warning"
        );
      }

    } catch (error) {
      const parseRuntime = Date.now() - stepStartTime;
      await logPipelineEvent(
        supabase,
        doc_id,
        "parsing",
        "FAILED",
        parseRuntime,
        {},
        error instanceof Error ? error.message : "Unknown error",
        "critical"
      );
      throw error;
    }

    // === ÉTAPE 2: RÈGLES PRÉ-ANALYTIQUES & URGENCES ===
    stepStartTime = Date.now();
    
    try {
      const rulesResponse = await fetch(
        `${supabaseUrl}/functions/v1/apply-rules`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${supabaseKey}`
          },
          body: JSON.stringify({ doc_id })
        }
      );

      if (!rulesResponse.ok) {
        throw new Error(`Rules application failed: ${rulesResponse.statusText}`);
      }

      const rulesData = await rulesResponse.json();
      const rulesRuntime = Date.now() - stepStartTime;

      await logPipelineEvent(
        supabase,
        doc_id,
        "rules",
        "SUCCESS",
        rulesRuntime,
        {
          urgence_niveau: rulesData.urgence.niveau,
          urgence_reason: rulesData.urgence.reason,
          nb_consignes: rulesData.nb_consignes
        }
      );

      await updateRealtimeStatus(supabase, doc_id, "RUNNING", "rules", {
        urgence_niveau: rulesData.urgence.niveau,
        runtime_ms: rulesRuntime,
      });

      await checkAlertRules(supabase, doc_id, "rules", rulesRuntime, {
        urgence_niveau: rulesData.urgence.niveau,
        urgence_reason: rulesData.urgence.reason
      });

    } catch (error) {
      const rulesRuntime = Date.now() - stepStartTime;
      await logPipelineEvent(
        supabase,
        doc_id,
        "rules",
        "FAILED",
        rulesRuntime,
        {},
        error instanceof Error ? error.message : "Unknown error",
        "critical"
      );
      throw error;
    }

    // === ÉTAPE 3: GÉNÉRATION MESSAGE PATIENT ===
    stepStartTime = Date.now();
    
    try {
      const messageResponse = await fetch(
        `${supabaseUrl}/functions/v1/generate-patient-message`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${supabaseKey}`
          },
          body: JSON.stringify({ doc_id })
        }
      );

      if (!messageResponse.ok) {
        throw new Error(`Message generation failed: ${messageResponse.statusText}`);
      }

      const messageData = await messageResponse.json();
      const messageRuntime = Date.now() - stepStartTime;

      await logPipelineEvent(
        supabase,
        doc_id,
        "message_final",
        "SUCCESS",
        messageRuntime,
        {
          statut: messageData.statut,
          length_message: messageData.message_text.length
        }
      );

      await updateRealtimeStatus(supabase, doc_id, "RUNNING", "message", {
        runtime_ms: messageRuntime,
      });

      // Récupérer confidence_global depuis ingestions
      const { data: ingestionData } = await supabase
        .from("ingestions")
        .select("confidence_global")
        .eq("doc_id", doc_id)
        .single();

      await checkAlertRules(supabase, doc_id, "message_final", messageRuntime, {
        confidence_global: ingestionData?.confidence_global || 0
      });

    } catch (error) {
      const messageRuntime = Date.now() - stepStartTime;
      await logPipelineEvent(
        supabase,
        doc_id,
        "message_final",
        "FAILED",
        messageRuntime,
        {},
        error instanceof Error ? error.message : "Unknown error",
        "critical"
      );
      throw error;
    }

    // === PIPELINE COMPLET ===
    const totalRuntime = Date.now() - pipelineStartTime;
    
    // Récupérer les données finales pour déterminer le statut final
    const [ingestionResult, rulesResult] = await Promise.all([
      supabase.from("ingestions").select("confidence_global").eq("doc_id", doc_id).single(),
      supabase.from("rules_outputs").select("urgence_json").eq("doc_id", doc_id).single()
    ]);

    const confidenceGlobal = ingestionResult.data?.confidence_global || 0;
    const urgenceNiveau = rulesResult.data?.urgence_json?.niveau || "U0";
    
    // Déterminer statut final (DONE ou REVIEW si low confidence)
    const finalStatus = confidenceGlobal < 0.75 ? "REVIEW" : "DONE";
    
    await logPipelineEvent(
      supabase,
      doc_id,
      "pipeline_complete",
      "SUCCESS",
      totalRuntime,
      { total_runtime_ms: totalRuntime }
    );

    // Mettre à jour le statut final dans realtime_ingestions
    await updateRealtimeStatus(supabase, doc_id, finalStatus, "notify", {
      confidence_global: confidenceGlobal,
      urgence_niveau: urgenceNiveau,
      runtime_ms: totalRuntime,
    });

    // Récupérer les données finales pour la réponse
    const [dossierResult] = await Promise.all([
      supabase.from("dossiers_patient").select("dossier_json").eq("doc_id", doc_id).single()
    ]);

    const dossier = dossierResult.data?.dossier_json as any;

    console.log(`[pipeline] Pipeline terminé pour ${doc_id} en ${totalRuntime}ms`);

    return new Response(
      JSON.stringify({
        doc_id,
        status: finalStatus,
        urgence: urgenceNiveau,
        confidence_global: confidenceGlobal,
        resume: `${dossier?.stats?.nb_tests_extraits || 0} tests extraits, urgent=${urgenceNiveau === "U1" || urgenceNiveau === "U2" ? "oui" : "non"}`,
        endpoint_dossier: `/get-dossier/${doc_id}`,
        runtime_ms: totalRuntime
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200
      }
    );

  } catch (error) {
    console.error("[pipeline] Erreur pipeline:", error);

    const totalRuntime = Date.now() - pipelineStartTime;
    
    if (currentDocId) {
      const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
      const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const supabase = createClient(supabaseUrl, supabaseKey);

      await logPipelineEvent(
        supabase,
        currentDocId,
        "pipeline_failed",
        "FAILED",
        totalRuntime,
        {},
        error instanceof Error ? error.message : "Unknown error",
        "critical"
      );

      // Mettre à jour le statut d'erreur dans realtime_ingestions
      await updateRealtimeStatus(supabase, currentDocId, "FAILED", "pipeline_failed", {
        error_code: "PIPELINE_ERROR",
        error_message: error instanceof Error ? error.message : "Unknown error",
        runtime_ms: totalRuntime,
      });
    }

    return new Response(
      JSON.stringify({
        doc_id: currentDocId || "unknown",
        status: "FAILED",
        step_failed: "pipeline",
        message: "Problème technique. L'ordonnance nécessite une revue.",
        error: error instanceof Error ? error.message : "Unknown error"
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500
      }
    );
  }
});
