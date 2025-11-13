// ============================================
// TEST-PATIENT-REAL-HDS - Test patient réel avec validation HDS complète
// ============================================

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface TestResult {
  test_id: string;
  ocr_status: "success" | "error";
  notification_status: "sent" | "failed";
  consignes_detected: string[];
  latency_ms: number;
  archived: boolean;
  details?: any;
  errors?: string[];
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const testId = `PATIENT_REAL_TEST_${Date.now()}`;
  const startTime = Date.now();
  const errors: string[] = [];

  try {
    console.log(`[${testId}] 🚀 Démarrage du test patient réel HDS`);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const INTERNAL_API_KEY = Deno.env.get("INTERNAL_API_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // ============================================
    // ÉTAPE 1 : Vérification de la configuration
    // ============================================
    console.log(`[${testId}] 1️⃣ Vérification de la configuration...`);

    const ocrProvider = Deno.env.get("OCR_PROVIDER");
    const mockOcr = Deno.env.get("MOCK_OCR");
    const notifDryRun = Deno.env.get("NOTIF_DRY_RUN");

    if (ocrProvider !== "google") {
      errors.push(`OCR_PROVIDER doit être 'google', trouvé: ${ocrProvider}`);
    }

    if (mockOcr === "true") {
      errors.push("MOCK_OCR doit être false pour un test réel");
    }

    if (notifDryRun === "true") {
      errors.push("NOTIF_DRY_RUN doit être false pour envoyer de vraies notifications");
    }

    // Vérifier GCP credentials
    const gcpCreds = Deno.env.get("GCP_VISION_CREDENTIALS_JSON");
    if (!gcpCreds) {
      errors.push("GCP_VISION_CREDENTIALS_JSON manquant");
    } else {
      try {
        const parsed = JSON.parse(gcpCreds);
        if (!parsed.client_email || !parsed.private_key || !parsed.project_id) {
          errors.push("GCP_VISION_CREDENTIALS_JSON incomplet");
        }
      } catch {
        errors.push("GCP_VISION_CREDENTIALS_JSON invalide");
      }
    }

    // Vérifier Twilio
    const twilioSid = Deno.env.get("TWILIO_ACCOUNT_SID");
    const twilioToken = Deno.env.get("TWILIO_AUTH_TOKEN");
    const twilioFrom = Deno.env.get("TWILIO_WHATSAPP_FROM");

    if (!twilioSid || !twilioToken) {
      errors.push("Credentials Twilio manquants");
    }

    if (!twilioFrom || !twilioFrom.startsWith("+")) {
      errors.push("TWILIO_WHATSAPP_FROM doit être au format E.164");
    }

    // Vérifier Resend (optionnel)
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const hasResend = !!resendKey;

    console.log(`[${testId}] Configuration:`, {
      ocrProvider,
      mockOcr,
      notifDryRun,
      hasGcp: !!gcpCreds,
      hasTwilio: !!(twilioSid && twilioToken),
      hasResend,
    });

    if (errors.length > 0) {
      await supabase.from("system_alerts").insert({
        alert_type: "OCR_REAL_ERROR",
        severity: "HIGH",
        message: `Configuration invalide pour test réel: ${errors.join(", ")}`,
        metadata_json: { test_id: testId, errors },
      });

      return new Response(
        JSON.stringify({
          success: false,
          test_id: testId,
          errors,
          message: "❌ Configuration invalide - test abandonné",
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
      );
    }

    // ============================================
    // ÉTAPE 2 : Upload d'un document de test
    // ============================================
    console.log(`[${testId}] 2️⃣ Upload du document de test...`);

    const { doc_id: uploadedDocId } = await req.json();

    if (!uploadedDocId) {
      throw new Error("doc_id requis. Uploader d'abord un document via l'interface.");
    }

    // Vérifier que le document existe
    const { data: ingestion, error: fetchError } = await supabase
      .from("ingestions")
      .select("doc_id, storage_uri")
      .eq("doc_id", uploadedDocId)
      .single();

    if (fetchError || !ingestion) {
      throw new Error(`Document ${uploadedDocId} non trouvé`);
    }

    console.log(`[${testId}] Document trouvé: ${uploadedDocId}`);

    // ============================================
    // ÉTAPE 3 : OCR réel via Google Vision
    // ============================================
    console.log(`[${testId}] 3️⃣ Analyse OCR réelle...`);

    const ocrStart = Date.now();
    const { data: ocrData, error: ocrError } = await supabase.functions.invoke(
      "ocr-dispatcher",
      {
        body: {
          doc_id: uploadedDocId,
          storage_uri: ingestion.storage_uri,
          provider: "google_vision",
        },
        headers: {
          'x-internal-key': INTERNAL_API_KEY
        }
      }
    );

    const ocrLatency = Date.now() - ocrStart;

    if (ocrError) {
      errors.push(`OCR error: ${ocrError.message}`);
      console.error(`[${testId}] ❌ OCR failed:`, ocrError);
    } else {
      console.log(`[${testId}] ✅ OCR completed in ${ocrLatency}ms`);
    }

    // Récupérer les résultats OCR
    const { data: ocrPayload } = await supabase
      .from("ocr_payloads")
      .select("payload_json")
      .eq("doc_id", uploadedDocId)
      .single();

    const confidence = ocrPayload?.payload_json?.confidence_global || 0;

    // ============================================
    // ÉTAPE 4-5 : Pipeline complet (parsing, rules, message)
    // ============================================
    console.log(`[${testId}] 4️⃣ Déclenchement du pipeline complet...`);

    const pipelineStart = Date.now();
    const { data: pipelineData, error: pipelineError } = await supabase.functions.invoke(
      "pipeline-orchestrator",
      {
        body: { doc_id: uploadedDocId },
        headers: {
          'x-internal-key': INTERNAL_API_KEY
        }
      }
    );

    const pipelineLatency = Date.now() - pipelineStart;

    if (pipelineError) {
      errors.push(`Pipeline error: ${pipelineError.message}`);
      console.error(`[${testId}] ❌ Pipeline failed:`, pipelineError);
    } else {
      console.log(`[${testId}] ✅ Pipeline completed in ${pipelineLatency}ms`);
    }

    // Récupérer les résultats du parsing
    const { data: parsedTests } = await supabase
      .from("parsed_tests")
      .select("tests_json")
      .eq("doc_id", uploadedDocId)
      .single();

    const testsDetected = parsedTests?.tests_json || [];

    // Récupérer les consignes générées
    const { data: rulesOutput } = await supabase
      .from("rules_outputs")
      .select("consignes_json")
      .eq("doc_id", uploadedDocId)
      .single();

    // Extraire les consignes individuelles depuis consignes_json (qui est déjà un array)
    const testsReconnus = rulesOutput?.consignes_json || [];
    const consignesDetected = testsReconnus.flatMap((test: any) => test.consignes || []);

    // Vérifier les notifications
    const { data: notifications } = await supabase
      .from("notifications_log")
      .select("*")
      .eq("doc_id", uploadedDocId)
      .order("horodatage_utc", { ascending: false });

    const notificationStatus =
      notifications && notifications.length > 0 && notifications.some((n) => n.statut === "SENT")
        ? "sent"
        : "failed";

    console.log(`[${testId}] 5️⃣ Notifications:`, {
      count: notifications?.length || 0,
      status: notificationStatus,
    });

    // ============================================
    // ÉTAPE 6 : Archivage HDS
    // ============================================
    console.log(`[${testId}] 6️⃣ Archivage HDS...`);

    const now = new Date();
    const year = now.getUTCFullYear();
    const month = String(now.getUTCMonth() + 1).padStart(2, "0");
    const archivePath = `${year}/${month}/${testId}.json`;

    const archiveData = {
      test_id: testId,
      doc_id: uploadedDocId,
      timestamp: now.toISOString(),
      ocr: {
        provider: ocrProvider,
        confidence,
        latency_ms: ocrLatency,
      },
      pipeline: {
        tests_detected: testsDetected.length,
        consignes_detected: consignesDetected.length,
        latency_ms: pipelineLatency,
      },
      notifications: notifications?.map((n) => ({
        canal: n.canal,
        statut: n.statut,
        horodatage: n.horodatage_utc,
      })),
    };

    const { error: uploadError } = await supabase.storage
      .from("hds-archive")
      .upload(archivePath, JSON.stringify(archiveData, null, 2), {
        contentType: "application/json",
        upsert: false,
      });

    const archived = !uploadError;

    if (uploadError) {
      console.warn(`[${testId}] ⚠️ Archive upload failed:`, uploadError);
    } else {
      console.log(`[${testId}] ✅ Archived to hds-archive/${archivePath}`);
    }

    // ============================================
    // ÉTAPE 7 : Journalisation audit
    // ============================================
    await supabase.from("audit_logs").insert({
      event: "patient_real_test",
      action: "test_execution",
      details_json: {
        test_id: testId,
        doc_id: uploadedDocId,
        ocr_status: errors.length === 0 ? "success" : "error",
        notification_status: notificationStatus,
        consignes_detected: consignesDetected,
        latency_ms: Date.now() - startTime,
        archived,
      },
      success: errors.length === 0,
    });

    // ============================================
    // RÉSULTAT FINAL
    // ============================================
    const totalLatency = Date.now() - startTime;

    const result: TestResult = {
      test_id: testId,
      ocr_status: errors.length === 0 ? "success" : "error",
      notification_status: notificationStatus,
      consignes_detected: consignesDetected, // Déjà un tableau de strings
      latency_ms: totalLatency,
      archived,
      details: {
        doc_id: uploadedDocId,
        confidence,
        tests_count: testsDetected.length,
        consignes_count: consignesDetected.length,
        notifications_count: notifications?.length || 0,
        ocr_latency_ms: ocrLatency,
        pipeline_latency_ms: pipelineLatency,
        archive_path: archived ? `hds-archive/${archivePath}` : null,
      },
    };

    if (errors.length > 0) {
      result.errors = errors;

      // Créer une alerte si erreurs
      await supabase.from("system_alerts").insert({
        alert_type: "OCR_REAL_ERROR",
        severity: "HIGH",
        message: `Test patient réel échoué: ${errors.join(", ")}`,
        metadata_json: { test_id: testId, errors, result },
      });
    }

    const statusMessage =
      errors.length === 0
        ? "✅ Test patient réel exécuté avec succès — pipeline complet validé."
        : `⚠️ Test terminé avec ${errors.length} erreur(s).`;

    console.log(`[${testId}] ${statusMessage}`);

    return new Response(JSON.stringify({ success: errors.length === 0, ...result, message: statusMessage }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    console.error(`[${testId}] ❌ Erreur critique:`, error);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    await supabase.from("system_alerts").insert({
      alert_type: "OCR_REAL_ERROR",
      severity: "CRITICAL",
      message: `Erreur critique dans test patient réel: ${error instanceof Error ? error.message : "Unknown"}`,
      metadata_json: { test_id: testId, error: error instanceof Error ? error.stack : String(error) },
    });

    return new Response(
      JSON.stringify({
        success: false,
        test_id: testId,
        error: error instanceof Error ? error.message : "Erreur inconnue",
        stack: error instanceof Error ? error.stack : undefined,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 }
    );
  }
});
