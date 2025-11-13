import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { corsHeaders } from "../_shared/cors.ts";
import { requireAuth } from "../_shared/security-v2.ts";
import { getOCRConfig } from "../_shared/ocr-config.ts";

interface ProductionGoLiveReport {
  timestamp: string;
  support_code: string;
  run_id: string;
  
  // Configuration
  ocr_provider_status: "google" | "mock";
  ocr_credentials_valid: boolean;
  notification_mode: "production" | "dry_run";
  
  // Test patient réel
  ocr_test_result: "success" | "failure";
  ocr_confidence: number;
  ocr_latency_ms: number;
  
  // Notification
  sms_status: "sent" | "pending" | "error";
  sms_sid?: string;
  sms_error?: string;
  
  // HDS Go Live
  hds_ready: boolean;
  hds_score: number;
  hds_validation_passed: boolean;
  hds_go_live_status: "CERTIFIED" | "BLOCKED" | "ROLLBACK";
  
  // Rollback
  rollback_state: "active" | "inactive";
  rollback_reason?: string;
  rollback_actions?: string[];
  
  // Pilote
  pilot_lbm: string;
  environment: "PRODUCTION" | "PREPROD";
  
  // Logs
  system_alerts_created: number;
  audit_logs_created: number;
  
  // Détails techniques
  test_doc_id?: string;
  pipeline_events?: any[];
  errors?: string[];
}

function generateSupportCode(): string {
  return `PROD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supportCode = generateSupportCode();
  const runId = `prod-pilot-${Date.now()}`;
  
  try {
    const ctx = await requireAuth(req, ['admin']);
    
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);
    
    const body = await req.json().catch(() => ({}));
    const { doc_id, pilot_lbm } = body;
    
    if (!doc_id) {
      return new Response(
        JSON.stringify({ error: "doc_id requis pour le test patient" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const lbmName = pilot_lbm || Deno.env.get("PILOT_LBM_NAME") || "LBM_PILOT_DEFAULT";
    
    console.log(`[${supportCode}] Démarrage Go Live Production Pilot pour ${lbmName}`);
    
    // Créer l'enregistrement du run
    await supabase.from("production_pilot_runs").insert({
      run_id: runId,
      pilot_lbm: lbmName,
      status: "running",
      test_doc_id: doc_id,
      created_by: ctx.userId,
      environment: "PREPROD"
    });
    
    const report: ProductionGoLiveReport = {
      timestamp: new Date().toISOString(),
      support_code: supportCode,
      run_id: runId,
      ocr_provider_status: "mock",
      ocr_credentials_valid: false,
      notification_mode: "dry_run",
      ocr_test_result: "failure",
      ocr_confidence: 0,
      ocr_latency_ms: 0,
      sms_status: "pending",
      hds_ready: false,
      hds_score: 0,
      hds_validation_passed: false,
      hds_go_live_status: "BLOCKED",
      rollback_state: "inactive",
      pilot_lbm: lbmName,
      environment: "PREPROD",
      system_alerts_created: 0,
      audit_logs_created: 0,
      errors: []
    };

    // ==================== PHASE 1: Validation pré-vol ====================
    console.log(`[${supportCode}] Phase 1: Validation de la configuration...`);
    
    const ocrConfig = getOCRConfig();
    report.ocr_provider_status = ocrConfig.mockEnabled ? "mock" : "google";
    
    // Vérifier GCP credentials
    const gcpCreds = Deno.env.get("GCP_VISION_CREDENTIALS_JSON");
    const gcpProjectId = Deno.env.get("GCP_PROJECT_ID");
    report.ocr_credentials_valid = !!(gcpCreds && gcpProjectId);
    
    // Vérifier mode notification
    const notifDryRun = Deno.env.get("NOTIF_DRY_RUN");
    report.notification_mode = notifDryRun === "false" ? "production" : "dry_run";
    
    if (ocrConfig.mockEnabled) {
      report.errors!.push("OCR_PROVIDER n'est pas configuré sur 'google'");
    }
    
    if (!report.ocr_credentials_valid) {
      report.errors!.push("GCP_VISION_CREDENTIALS_JSON non configuré");
    }
    
    if (report.notification_mode === "dry_run") {
      report.errors!.push("NOTIF_DRY_RUN=true - les SMS ne seront pas envoyés");
    }
    
    await supabase.from("audit_logs").insert({
      actor_user_id: ctx.userId,
      event: "production_pilot.config_check",
      action: "validate",
      success: report.errors!.length === 0,
      details_json: {
        ocr_provider: report.ocr_provider_status,
        notification_mode: report.notification_mode,
        errors: report.errors
      }
    });
    report.audit_logs_created++;

    // ==================== PHASE 2: Test patient complet ====================
    console.log(`[${supportCode}] Phase 2: Test patient réel avec ${doc_id}...`);
    
    const ocrStart = Date.now();
    const { data: testResult, error: testError } = await supabase.functions.invoke(
      "test-patient-real-hds",
      {
        body: { doc_id },
        headers: { "x-api-key": Deno.env.get("INTERNAL_API_KEY")! }
      }
    );
    report.ocr_latency_ms = Date.now() - ocrStart;
    
    if (testError || !testResult) {
      report.errors!.push(`Test patient échoué: ${testError?.message || "Erreur inconnue"}`);
      report.ocr_test_result = "failure";
    } else {
      report.ocr_test_result = testResult.success ? "success" : "failure";
      report.ocr_confidence = testResult.ocr_confidence || 0;
      report.sms_status = testResult.sms_sent ? "sent" : "error";
      report.sms_sid = testResult.sms_sid;
      report.test_doc_id = doc_id;
      
      if (!testResult.success) {
        report.errors!.push(...(testResult.errors || []));
      }
    }

    // ==================== PHASE 3: Validation HDS ====================
    console.log(`[${supportCode}] Phase 3: Validation HDS...`);
    
    const { data: goLiveData, error: goLiveError } = await supabase.functions.invoke(
      "hds-go-live-orchestrator",
      {
        body: { phase: "validate_only", force: false }
      }
    );
    
    if (goLiveError || !goLiveData) {
      report.errors!.push(`Validation HDS échouée: ${goLiveError?.message || "Erreur"}`);
      report.hds_validation_passed = false;
    } else {
      report.hds_score = goLiveData.metrics?.hds_health_score || 0;
      report.hds_validation_passed = goLiveData.can_proceed || false;
      report.hds_ready = goLiveData.can_proceed && report.hds_score >= 90;
      
      if (!report.hds_ready) {
        const failedCriteria = (goLiveData.criteria || [])
          .filter((c: any) => c.status === 'fail')
          .map((c: any) => c.label);
        report.errors!.push(`Critères HDS non satisfaits: ${failedCriteria.join(", ")}`);
      }
    }

    // ==================== PHASE 4: Décision Go Live ou Rollback ====================
    const shouldProceed = 
      report.ocr_test_result === "success" &&
      report.ocr_confidence >= 0.75 &&
      report.sms_status === "sent" &&
      report.hds_ready &&
      report.errors!.length === 0;
    
    if (shouldProceed) {
      console.log(`[${supportCode}] Phase 4: Exécution Go Live PRODUCTION...`);
      
      // Appeler l'orchestrateur Go Live en mode execute
      const { data: execData, error: execError } = await supabase.functions.invoke(
        "hds-go-live-orchestrator",
        {
          body: { phase: "execute", force: false }
        }
      );
      
      if (execError || !execData?.success) {
        report.hds_go_live_status = "ROLLBACK";
        report.rollback_state = "active";
        report.rollback_reason = "Échec de l'activation Go Live";
        report.errors!.push(`Go Live échoué: ${execError?.message || "Erreur"}`);
        
        // Trigger rollback
        await supabase.functions.invoke("force-production-rollback", {
          body: { reason: "go_live_failed", run_id: runId }
        });
      } else {
        report.hds_go_live_status = "CERTIFIED";
        report.environment = "PRODUCTION";
        
        // Créer alerte de succès
        await supabase.from("system_alerts").insert({
          alert_type: "production_pilot_success",
          severity: "INFO",
          message: `Go Live Production réussi pour ${lbmName}`,
          metadata_json: {
            run_id: runId,
            support_code: supportCode,
            lbm: lbmName,
            ocr_confidence: report.ocr_confidence
          }
        });
        report.system_alerts_created++;
      }
    } else {
      console.log(`[${supportCode}] Phase 4: ROLLBACK automatique - critères non satisfaits`);
      
      report.hds_go_live_status = "ROLLBACK";
      report.rollback_state = "active";
      report.rollback_reason = `Validation échouée: ${report.errors!.join("; ")}`;
      report.rollback_actions = [
        "ENVIRONMENT maintenu en PREPROD",
        "Alerte critique créée",
        "Go Live annulé"
      ];
      
      // Créer alerte critique
      await supabase.from("system_alerts").insert({
        alert_type: "production_pilot_blocked",
        severity: "CRITICAL",
        message: `Go Live Production bloqué pour ${lbmName}: ${report.rollback_reason}`,
        metadata_json: {
          run_id: runId,
          support_code: supportCode,
          errors: report.errors
        }
      });
      report.system_alerts_created++;
    }

    // ==================== PHASE 5: Finalisation ====================
    const finalStatus = report.hds_go_live_status === "CERTIFIED" ? "success" : 
                        report.hds_go_live_status === "ROLLBACK" ? "rollback" : "failure";
    
    await supabase.from("production_pilot_runs").update({
      status: finalStatus,
      completed_at_utc: new Date().toISOString(),
      report_json: report,
      ocr_provider: report.ocr_provider_status,
      ocr_confidence: report.ocr_confidence,
      sms_sid: report.sms_sid,
      sms_status: report.sms_status,
      hds_score: report.hds_score,
      rollback_triggered: report.rollback_state === "active",
      rollback_reason: report.rollback_reason,
      environment: report.environment
    }).eq("run_id", runId);
    
    // Audit final
    await supabase.from("audit_logs").insert({
      actor_user_id: ctx.userId,
      event: "production_pilot.complete",
      action: finalStatus,
      success: finalStatus === "success",
      details_json: {
        run_id: runId,
        support_code: supportCode,
        lbm: lbmName,
        environment: report.environment,
        hds_status: report.hds_go_live_status
      }
    });
    report.audit_logs_created++;
    
    console.log(`[${supportCode}] Go Live Production Pilot terminé: ${finalStatus}`);
    
    return new Response(
      JSON.stringify(report),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
    
  } catch (error: any) {
    console.error(`[${supportCode}] Erreur fatale:`, error);
    
    return new Response(
      JSON.stringify({
        error: "Go Live Production Pilot échoué",
        support_code: supportCode,
        message: error.message
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
