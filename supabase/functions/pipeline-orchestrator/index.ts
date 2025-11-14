import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { logEvent } from "../_shared/secure-logger.ts";
import { getOCRConfig } from "../_shared/ocr-config.ts";
import { initCircuitBreaker, isCircuitOpen, recordSuccess, recordFailure } from "../_shared/circuit-breaker.ts";
import { corsHeaders, requireInternalKey } from "../_shared/security-v2.ts";
import { DocIdRequestSchema, validateRequest } from "../_shared/validation.ts";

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
  severity: "info" | "warning" | "error" | null = null
) {
  const payloadToLog = error_message 
    ? { ...payload, error_message }
    : payload;
  
  if (runtime_ms !== null) {
    payloadToLog.runtime_ms = runtime_ms;
  }

  await logEvent(
    supabase,
    doc_id,
    step,
    status,
    payloadToLog,
    { pii: true, hashPII: true, severity: (severity || "info") as "info" | "warning" | "error" },
    runtime_ms
  );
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

// Timeout global pour tout le pipeline: 14 secondes (pour rester sous 15s)
const PIPELINE_TIMEOUT_MS = 14000;

// Retry configuration
const RETRY_CONFIG = {
  maxRetries: 2,
  initialDelayMs: 100,
  maxDelayMs: 2000,
  backoffMultiplier: 2,
};

// Retry helper with exponential backoff
async function retryWithBackoff<T>(
  operation: () => Promise<T>,
  operationName: string,
  supabase: any,
  doc_id: string,
  config = RETRY_CONFIG
): Promise<T> {
  let lastError: Error | null = null;
  
  for (let attempt = 0; attempt <= config.maxRetries; attempt++) {
    try {
      if (attempt > 0) {
        const delay = Math.min(
          config.initialDelayMs * Math.pow(config.backoffMultiplier, attempt - 1),
          config.maxDelayMs
        );
        
        console.log(`[retry] ${operationName} - Tentative ${attempt + 1}/${config.maxRetries + 1} après ${delay}ms`);
        
        // Log retry attempt
        await supabase.from("audit_logs").insert({
          function_name: "pipeline-orchestrator",
          action: `${operationName}_retry`,
          event: "retry_attempt",
          doc_id: doc_id,
          success: false,
          details_json: {
            attempt,
            delay_ms: delay,
            error: lastError?.message
          }
        });
        
        await new Promise(resolve => setTimeout(resolve, delay));
      }
      
      const result = await operation();
      
      // Log successful retry if this wasn't the first attempt
      if (attempt > 0) {
        await supabase.from("audit_logs").insert({
          function_name: "pipeline-orchestrator",
          action: `${operationName}_retry`,
          event: "retry_success",
          doc_id: doc_id,
          success: true,
          details_json: { successful_attempt: attempt + 1 }
        });
      }
      
      return result;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      
      // Don't retry on non-timeout errors
      if (!lastError.message.toLowerCase().includes('timeout') && 
          !lastError.message.toLowerCase().includes('fetch')) {
        throw lastError;
      }
      
      if (attempt === config.maxRetries) {
        // Log final failure
        await supabase.from("audit_logs").insert({
          function_name: "pipeline-orchestrator",
          action: `${operationName}_retry`,
          event: "retry_exhausted",
          doc_id: doc_id,
          success: false,
          details_json: {
            total_attempts: attempt + 1,
            final_error: lastError.message
          }
        });
        
        throw lastError;
      }
    }
  }
  
  throw lastError || new Error("Retry failed");
}

serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const headers = corsHeaders(origin);

  if (req.method === "OPTIONS") {
    return new Response(null, { headers });
  }

  const pipelineStartTime = Date.now();
  let currentDocId = "";

  // Wrapper pour timeout global du pipeline
  const pipelineTimeoutPromise = new Promise<Response>((_, reject) => {
    setTimeout(() => reject(new Error("PIPELINE_TIMEOUT")), PIPELINE_TIMEOUT_MS);
  });

  const executePipeline = async (): Promise<Response> => {
    try {
      // Require internal API key (service-to-service calls only)
      requireInternalKey(req);

      // Validate input with centralized validation
      const { doc_id } = await validateRequest(req, DocIdRequestSchema);

      currentDocId = doc_id;
      console.log(`[pipeline] Démarrage du pipeline pour ${doc_id}`);

      const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
      const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const supabase = createClient(supabaseUrl, supabaseKey);

    // Initialiser les circuit breakers pour tous les composants
    await Promise.all([
      initCircuitBreaker(supabase, "parse-prescription", { thresholdFailures: 5, resetTimeoutSeconds: 300 }),
      initCircuitBreaker(supabase, "apply-rules", { thresholdFailures: 5, resetTimeoutSeconds: 300 }),
      initCircuitBreaker(supabase, "generate-patient-message", { thresholdFailures: 5, resetTimeoutSeconds: 300 }),
      initCircuitBreaker(supabase, "notify-urgency", { thresholdFailures: 3, resetTimeoutSeconds: 180 }),
    ]);

    // Vérifier le mode FREE et logger le flag
    const ocrConfig = getOCRConfig();
    const freeModeActive = ocrConfig.mockEnabled;
    
    if (freeModeActive) {
      console.log(`[pipeline] 🔒 FREE MODE ACTIF - OCR mock=${ocrConfig.mockEnabled}, provider=${ocrConfig.provider}`);
    }

    // Log du début du pipeline avec flag FREE_MODE
    await logPipelineEvent(supabase, doc_id, "ingestion", "STARTED", null, {
      free_mode: freeModeActive,
      ocr_provider: ocrConfig.provider,
      mock_enabled: ocrConfig.mockEnabled
    });
    await updateRealtimeStatus(supabase, doc_id, "RUNNING", "ingestion");

    // === ÉTAPE 1: PARSING (OCR déjà fait lors de l'ingestion) ===
    let stepStartTime = Date.now();
    
    // Vérifier circuit breaker
    if (await isCircuitOpen(supabase, "parse-prescription")) {
      throw new Error("Circuit ouvert: parse-prescription indisponible");
    }

    try {
      // Timeout de 8 secondes pour parsing avec Promise.race
      const parseTimeout = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error("Parsing timeout (8s)")), 8000);
      });

      const parseWithRetry = await retryWithBackoff(
        async () => {
          const parseRequest = fetch(
            `${supabaseUrl}/functions/v1/parse-prescription`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${supabaseKey}`,
                "x-internal-key": Deno.env.get("INTERNAL_API_KEY")!
              },
              body: JSON.stringify({ doc_id })
            }
          );

          const parseResponse = await Promise.race([parseRequest, parseTimeout]);

          if (!parseResponse.ok) {
            const errorBody = await parseResponse.text();
            console.error(`[pipeline] parse-prescription failed (${parseResponse.status}): ${errorBody}`);
            throw new Error(`Parsing failed: ${parseResponse.statusText}`);
          }

          return parseResponse.json();
        },
        "parse-prescription",
        supabase,
        doc_id
      );

      const parseData = parseWithRetry;
      const parseRuntime = Date.now() - stepStartTime;

      // Enregistrer succès circuit breaker
      await recordSuccess(supabase, "parse-prescription");

      // Log de performance dans audit_logs
      await supabase.from("audit_logs").insert({
        function_name: "pipeline-orchestrator",
        action: "parsing_step",
        event: "step_completed",
        doc_id: doc_id,
        success: true,
        duration_ms: parseRuntime,
        details_json: {
          nb_tests_extraits: parseData.nb_tests_extraits,
          stats: parseData.stats
        }
      });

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
      const errorMsg = error instanceof Error ? error.message : "Unknown error";
      const isTimeout = errorMsg.includes("timeout");
      
      // Enregistrer échec circuit breaker
      await recordFailure(supabase, "parse-prescription", errorMsg);
      
      // Log dans audit_logs
      await supabase.from("audit_logs").insert({
        function_name: "pipeline-orchestrator",
        action: "parsing_step",
        event: isTimeout ? "step_timeout" : "step_failed",
        doc_id: doc_id,
        success: false,
        duration_ms: parseRuntime,
        details_json: { error: errorMsg, timeout: isTimeout }
      });
      
      await logPipelineEvent(
        supabase,
        doc_id,
        "parsing",
        isTimeout ? "TIMEOUT" : "FAILED",
        parseRuntime,
        {},
        errorMsg,
        "error"
      );
      throw error;
    }

    // === ÉTAPE 2: RÈGLES PRÉ-ANALYTIQUES & URGENCES ===
    stepStartTime = Date.now();
    
    // Vérifier circuit breaker
    if (await isCircuitOpen(supabase, "apply-rules")) {
      throw new Error("Circuit ouvert: apply-rules indisponible");
    }

    try {
      // Timeout de 3 secondes pour apply-rules avec Promise.race
      const rulesTimeout = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error("Apply-rules timeout (3s)")), 3000);
      });

      const rulesWithRetry = await retryWithBackoff(
        async () => {
          const rulesRequest = fetch(
            `${supabaseUrl}/functions/v1/apply-rules`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${supabaseKey}`,
                "x-internal-key": Deno.env.get("INTERNAL_API_KEY")!
              },
              body: JSON.stringify({ doc_id })
            }
          );

          const rulesResponse = await Promise.race([rulesRequest, rulesTimeout]);

          if (!rulesResponse.ok) {
            const errorBody = await rulesResponse.text();
            console.error(`[pipeline] apply-rules failed (${rulesResponse.status}): ${errorBody}`);
            throw new Error(`Rules application failed: ${rulesResponse.statusText}`);
          }

          return rulesResponse.json();
        },
        "apply-rules",
        supabase,
        doc_id
      );

      const rulesData = rulesWithRetry;
      const rulesRuntime = Date.now() - stepStartTime;

      // Enregistrer succès circuit breaker
      await recordSuccess(supabase, "apply-rules");

      // Log de performance dans audit_logs
      await supabase.from("audit_logs").insert({
        function_name: "pipeline-orchestrator",
        action: "rules_step",
        event: "step_completed",
        doc_id: doc_id,
        success: true,
        duration_ms: rulesRuntime,
        details_json: {
          urgence_niveau: rulesData.urgence.niveau,
          urgence_reason: rulesData.urgence.reason,
          nb_consignes: rulesData.nb_consignes
        }
      });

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

      // Notification automatique pour urgences U1 et U2 (professionnels)
      console.log(`[pipeline] 🔔 Vérification notifications pour doc ${doc_id}, urgence: ${rulesData.urgence.niveau}, nb_tests: ${rulesData.nb_tests || 0}`);
      
      if (["U1", "U2"].includes(rulesData.urgence.niveau)) {
        console.log(`[pipeline] ✅ Conditions remplies pour notify-urgency (niveau ${rulesData.urgence.niveau})`);
        console.log(`[pipeline] Déclenchement notification urgence ${rulesData.urgence.niveau} pour ${doc_id}`);
        
        // Vérifier circuit breaker notify
        const circuitOpen = await isCircuitOpen(supabase, "notify-urgency");
        console.log(`[pipeline] Circuit breaker notify-urgency status: ${circuitOpen ? 'OPEN' : 'CLOSED'}`);
        
        if (!circuitOpen) {
          try {
            const notifyResponse = await fetch(
              `${supabaseUrl}/functions/v1/notify-urgency`,
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "Authorization": `Bearer ${supabaseKey}`
                },
                body: JSON.stringify({
                  doc_id,
                  urgence_niveau: rulesData.urgence.niveau,
                  urgence_reason: rulesData.urgence.reason,
                  deadline_hours: rulesData.urgence.deadline_hours,
                  nb_tests: rulesData.nb_tests || 0,
                })
              }
            );

            if (notifyResponse.ok) {
              const notifyData = await notifyResponse.json();
              console.log(`[pipeline] Notifications professionnels ${rulesData.urgence.niveau} envoyées:`, notifyData.results);
              await recordSuccess(supabase, "notify-urgency");
            } else {
              console.warn(`[pipeline] Échec notification professionnels ${rulesData.urgence.niveau}:`, await notifyResponse.text());
              await recordFailure(supabase, "notify-urgency", "Failed to send notification");
            }
          } catch (notifyError) {
            console.error(`[pipeline] Erreur notification professionnels ${rulesData.urgence.niveau}:`, notifyError);
            await recordFailure(supabase, "notify-urgency", notifyError instanceof Error ? notifyError.message : "Unknown error");
            // Ne pas bloquer le pipeline si la notification échoue
          }
        } else {
          console.warn(`[pipeline] Circuit notify-urgency ouvert, notification ignorée`);
        }
      }

    } catch (error) {
      const rulesRuntime = Date.now() - stepStartTime;
      const errorMsg = error instanceof Error ? error.message : "Unknown error";
      const isTimeout = errorMsg.includes("timeout");
      
      // Enregistrer échec circuit breaker
      await recordFailure(supabase, "apply-rules", errorMsg);
      
      // Log dans audit_logs
      await supabase.from("audit_logs").insert({
        function_name: "pipeline-orchestrator",
        action: "rules_step",
        event: isTimeout ? "step_timeout" : "step_failed",
        doc_id: doc_id,
        success: false,
        duration_ms: rulesRuntime,
        details_json: { error: errorMsg, timeout: isTimeout }
      });
      
      await logPipelineEvent(
        supabase,
        doc_id,
        "rules",
        isTimeout ? "TIMEOUT" : "FAILED",
        rulesRuntime,
        {},
        errorMsg,
        "error"
      );
      throw error;
    }

    // === ÉTAPE 3: GÉNÉRATION MESSAGE PATIENT ===
    stepStartTime = Date.now();
    
    // Vérifier circuit breaker
    if (await isCircuitOpen(supabase, "generate-patient-message")) {
      throw new Error("Circuit ouvert: generate-patient-message indisponible");
    }

    try {
      // Timeout de 3 secondes pour message generation avec Promise.race
      const messageTimeout = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error("Message generation timeout (3s)")), 3000);
      });

      const messageWithRetry = await retryWithBackoff(
        async () => {
          const messageRequest = fetch(
            `${supabaseUrl}/functions/v1/generate-patient-message`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${supabaseKey}`,
                "x-internal-key": Deno.env.get("INTERNAL_API_KEY")!
              },
              body: JSON.stringify({ doc_id })
            }
          );

          const messageResponse = await Promise.race([messageRequest, messageTimeout]);

          if (!messageResponse.ok) {
            throw new Error(`Message generation failed: ${messageResponse.statusText}`);
          }

          return messageResponse.json();
        },
        "generate-patient-message",
        supabase,
        doc_id
      );

      const messageData = messageWithRetry;
      const messageRuntime = Date.now() - stepStartTime;

      // Enregistrer succès circuit breaker
      await recordSuccess(supabase, "generate-patient-message");

      // Log de performance dans audit_logs
      await supabase.from("audit_logs").insert({
        function_name: "pipeline-orchestrator",
        action: "message_step",
        event: "step_completed",
        doc_id: doc_id,
        success: true,
        duration_ms: messageRuntime,
        details_json: {
          statut: messageData.statut,
          length_message: messageData.message_length
        }
      });

      await logPipelineEvent(
        supabase,
        doc_id,
        "message_final",
        "SUCCESS",
        messageRuntime,
        {
          statut: messageData.statut,
          length_message: messageData.message_length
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

      // === NOTIFICATION PATIENT (après génération du dossier) ===
      // Récupérer les données d'urgence pour déterminer si on notifie le patient
      const { data: rulesOutputData } = await supabase
        .from("rules_outputs")
        .select("urgence_json")
        .eq("doc_id", doc_id)
        .single();
      
      const urgenceNiveau = rulesOutputData?.urgence_json?.niveau || "U0";
      
      // Notification patient (tous niveaux sauf U0)
      if (urgenceNiveau !== "U0") {
        console.log(`[pipeline] ✅ Conditions remplies pour notify-patient (niveau ${urgenceNiveau} != U0)`);
        console.log(`[pipeline] Déclenchement notification patient pour ${doc_id}`);
        
        // Vérifier que le patient existe dans la table patients
        const { data: patientData, error: patientCheckError } = await supabase
          .from('patients')
          .select('email, telephone, consentement_notification')
          .eq('doc_id', doc_id)
          .maybeSingle();
        
        if (patientCheckError) {
          console.error(`[pipeline] ⚠️ Erreur vérification patient:`, patientCheckError);
        } else if (!patientData) {
          console.warn(`[pipeline] ⚠️ Aucun patient trouvé pour doc_id: ${doc_id} - notification ignorée`);
        } else {
          console.log(`[pipeline] 📧 Patient trouvé: email=${patientData.email}, tel=${patientData.telephone}, consentement=${patientData.consentement_notification}`);
        }
        
        try {
          const patientNotifyResponse = await fetch(
            `${supabaseUrl}/functions/v1/notify-patient`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${supabaseKey}`
              },
              body: JSON.stringify({ doc_id })
            }
          );

          if (patientNotifyResponse.ok) {
            console.log(`[pipeline] ✅ Notification patient envoyée avec succès pour ${doc_id}`);
          } else {
            const errorText = await patientNotifyResponse.text();
            console.warn(`[pipeline] ⚠️ Échec notification patient (non bloquant):`, errorText);
          }
        } catch (patientNotifyError) {
          console.error(`[pipeline] ⚠️ Erreur notification patient (non bloquant):`, patientNotifyError);
          // Ne pas bloquer le pipeline
        }
      } else {
        console.log(`[pipeline] ℹ️ Niveau U0 détecté - notification patient non envoyée`);
      }

    } catch (error) {
      const messageRuntime = Date.now() - stepStartTime;
      const errorMsg = error instanceof Error ? error.message : "Unknown error";
      const isTimeout = errorMsg.includes("timeout");
      
      // Enregistrer échec circuit breaker
      await recordFailure(supabase, "generate-patient-message", errorMsg);
      
      // Log dans audit_logs
      await supabase.from("audit_logs").insert({
        function_name: "pipeline-orchestrator",
        action: "message_step",
        event: isTimeout ? "step_timeout" : "step_failed",
        doc_id: doc_id,
        success: false,
        duration_ms: messageRuntime,
        details_json: { error: errorMsg, timeout: isTimeout }
      });
      
      await logPipelineEvent(
        supabase,
        doc_id,
        "message_final",
        isTimeout ? "TIMEOUT" : "FAILED",
        messageRuntime,
        {},
        errorMsg,
        "error"
      );
      throw error;
    }

      // === PIPELINE COMPLET ===
      const totalRuntime = Date.now() - pipelineStartTime;
      
      // Log de performance globale dans audit_logs
      await supabase.from("audit_logs").insert({
        function_name: "pipeline-orchestrator",
        action: "pipeline_complete",
        event: "pipeline_success",
        doc_id: doc_id,
        success: true,
        duration_ms: totalRuntime,
        details_json: { total_runtime_ms: totalRuntime }
      });
    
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

    // CRITIQUE: Mettre à jour le statut final dans ingestions (pour metrics HDS)
    await supabase
      .from("ingestions")
      .update({
        status: finalStatus,
        runtime_ms: totalRuntime,
        confidence_global: confidenceGlobal
      })
      .eq("doc_id", doc_id);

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
        "error"
      );

      // Mettre à jour le statut d'erreur dans realtime_ingestions
      await updateRealtimeStatus(supabase, currentDocId, "FAILED", "notify", {
        error_code: "PIPELINE_ERROR",
        error_message: error instanceof Error ? error.message : "Unknown error",
        runtime_ms: totalRuntime,
      });

      // CRITIQUE: Mettre à jour le statut FAILED dans ingestions (pour metrics HDS)
      await supabase
        .from("ingestions")
        .update({
          status: "FAILED",
          error_code: "PIPELINE_ERROR",
          error_message: error instanceof Error ? error.message : "Unknown error",
          runtime_ms: totalRuntime
        })
        .eq("doc_id", currentDocId);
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
  };

  // Execute pipeline with global timeout
  try {
    return await Promise.race([executePipeline(), pipelineTimeoutPromise]);
  } catch (error) {
    if (error instanceof Error && error.message === "PIPELINE_TIMEOUT") {
      console.error(`[pipeline] Global timeout exceeded (${PIPELINE_TIMEOUT_MS}ms)`);
      
      if (currentDocId) {
        const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
        const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
        const supabase = createClient(supabaseUrl, supabaseKey);
        
        await updateRealtimeStatus(supabase, currentDocId, "TIMEOUT", "pipeline_timeout");
      }
      
      return new Response(
        JSON.stringify({
          doc_id: currentDocId || "unknown",
          status: "TIMEOUT",
          message: "Pipeline exceeded maximum execution time",
          error: "PIPELINE_TIMEOUT"
        }),
        {
          headers: { ...headers, "Content-Type": "application/json" },
          status: 408
        }
      );
    }
    throw error;
  }
});
