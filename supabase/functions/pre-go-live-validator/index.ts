import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { corsHeaders } from "../_shared/cors.ts";

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const supabase = createClient(supabaseUrl, supabaseKey);
  
  const start = Date.now();
  const report: any = { 
    timestamp: new Date().toISOString(), 
    go_live_ready: false 
  };

  try {
    console.log("[PRE-GO-LIVE] Starting validation checks...");

    // 1️⃣ CONFIGURATION CHECK
    console.log("[PRE-GO-LIVE] 1/8 - Checking configuration...");
    const { data: configData } = await supabase
      .from("system_config")
      .select("config_key, config_value");
    
    const cfg: Record<string, string> = {};
    configData?.forEach(item => {
      cfg[item.config_key] = item.config_value;
    });

    const requiredKeys = [
      "OCR_PROVIDER",
      "TWILIO_ACCOUNT_SID",
      "TWILIO_AUTH_TOKEN",
      "NOTIF_DRY_RUN",
      "PILOT_LBM_NAME"
    ];
    
    const missing = requiredKeys.filter(k => !Deno.env.get(k));
    report.config_status = missing.length ? "INCOMPLETE" : "PASS";
    report.missing_keys = missing;
    console.log(`[PRE-GO-LIVE] Config: ${report.config_status}, Missing: ${missing.join(', ') || 'none'}`);

    // 2️⃣ OCR TEST
    console.log("[PRE-GO-LIVE] 2/8 - Testing OCR...");
    const ocrStart = Date.now();
    try {
      const { data: ocrTest, error: ocrError } = await supabase.functions.invoke('test-ocr-real', {
        body: { test_mode: true }
      });
      
      if (ocrError) {
        report.ocr_status = "FAIL";
        report.ocr_error = ocrError.message;
        report.ocr_confidence = 0;
        console.error(`[PRE-GO-LIVE] OCR error:`, ocrError);
      } else if (ocrTest && typeof ocrTest.confidence === 'number') {
        report.ocr_status = ocrTest.confidence >= 0.85 ? "PASS" : "FAIL";
        report.ocr_confidence = ocrTest.confidence;
        console.log(`[PRE-GO-LIVE] OCR: ${report.ocr_status}, confidence: ${ocrTest.confidence}`);
      } else {
        report.ocr_status = "FAIL";
        report.ocr_error = "No OCR data returned or invalid format";
        report.ocr_confidence = 0;
        console.error(`[PRE-GO-LIVE] OCR: Invalid response format`, ocrTest);
      }
      report.ocr_latency_ms = Date.now() - ocrStart;
    } catch (e: any) {
      report.ocr_status = "FAIL";
      report.ocr_error = e.message || "Unknown OCR error";
      report.ocr_confidence = 0;
      report.ocr_latency_ms = Date.now() - ocrStart;
      console.error(`[PRE-GO-LIVE] OCR failed:`, e);
    }

    // 3️⃣ TWILIO TEST (connectivity check only - no SMS sent)
    console.log("[PRE-GO-LIVE] 3/8 - Testing Twilio...");
    const smsStart = Date.now();
    try {
      const twilioSid = Deno.env.get("TWILIO_ACCOUNT_SID");
      const twilioToken = Deno.env.get("TWILIO_AUTH_TOKEN");

      if (!twilioSid || !twilioToken) {
        report.twilio_status = "SKIP";
        report.twilio_reason = "Missing Twilio credentials";
        console.log("[PRE-GO-LIVE] Twilio: SKIP (missing credentials)");
      } else {
        // Test connectivity by fetching account details (no SMS sent, no cost)
        const twilioAccountCheck = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}.json`,
          {
            headers: {
              Authorization: `Basic ${btoa(twilioSid + ":" + twilioToken)}`,
            },
          }
        );
        
        if (twilioAccountCheck.ok) {
          report.twilio_status = "PASS";
          report.twilio_reason = "Twilio credentials verified (no SMS sent)";
          console.log("[PRE-GO-LIVE] Twilio: PASS (connectivity verified)");
        } else {
          const errorText = await twilioAccountCheck.text();
          report.twilio_status = "FAIL";
          report.twilio_error = `HTTP ${twilioAccountCheck.status}: ${errorText.substring(0, 100)}`;
          console.error(`[PRE-GO-LIVE] Twilio: FAIL (${twilioAccountCheck.status})`);
        }
        report.twilio_latency_ms = Date.now() - smsStart;
      }
    } catch (e: any) {
      report.twilio_status = "FAIL";
      report.twilio_error = e.message || "Unknown Twilio error";
      report.twilio_latency_ms = Date.now() - smsStart;
      console.error(`[PRE-GO-LIVE] Twilio failed:`, e);
    }

    // 4️⃣ HDS VALIDATION
    console.log("[PRE-GO-LIVE] 4/8 - Validating HDS compliance...");
    try {
      const { data: hdsData, error: hdsError } = await supabase.functions.invoke(
        'hds-go-live-orchestrator',
        { body: { phase: 'validate_only', dry_run: true } }
      );
      
      if (hdsError) {
        report.hds_status = "FAIL";
        report.hds_error = hdsError.message || "HDS validation function error";
        report.hds_score = 0;
        console.error("[PRE-GO-LIVE] HDS error:", hdsError);
      } else if (hdsData && typeof hdsData.validation?.overall_score === 'number') {
        const hdsScore = hdsData.validation.overall_score;
        report.hds_status = hdsScore >= 90 ? "PASS" : "FAIL";
        report.hds_score = hdsScore;
        report.hds_details = hdsData.validation;
        console.log(`[PRE-GO-LIVE] HDS: ${report.hds_status}, score: ${hdsScore}`);
      } else {
        report.hds_status = "FAIL";
        report.hds_error = "Invalid HDS response format or missing score";
        report.hds_score = 0;
        console.error("[PRE-GO-LIVE] HDS: Invalid response", hdsData);
      }
    } catch (e: any) {
      report.hds_status = "FAIL";
      report.hds_error = e.message || "Unknown HDS validation error";
      report.hds_score = 0;
      console.error(`[PRE-GO-LIVE] HDS failed:`, e);
    }

    // 5️⃣ ALERTS CHECK
    console.log("[PRE-GO-LIVE] 5/8 - Checking critical alerts...");
    const { data: alerts } = await supabase
      .from("system_alerts")
      .select("id, alert_type, severity")
      .eq("resolved", false)
      .eq("severity", "CRITICAL");
    
    report.critical_alerts_count = alerts?.length || 0;
    report.alerts_status = (alerts?.length || 0) === 0 ? "PASS" : "FAIL";
    console.log(`[PRE-GO-LIVE] Alerts: ${report.alerts_status}, critical count: ${report.critical_alerts_count}`);

    // 6️⃣ MONITORING CHECK
    console.log("[PRE-GO-LIVE] 6/8 - Checking monitoring status...");
    const { data: ocrStats } = await supabase
      .from("ocr_usage_tracking")
      .select("document_count, cost_usd")
      .order("month_period", { ascending: false })
      .limit(1)
      .maybeSingle();
    
    const docCount = ocrStats?.document_count || 0;
    const costUsd = ocrStats?.cost_usd || 0;
    report.ocr_usage = { document_count: docCount, cost_usd: costUsd };
    report.monitoring_status = (docCount < 1000 && costUsd < 1.5) ? "PASS" : "WARN";
    console.log(`[PRE-GO-LIVE] Monitoring: ${report.monitoring_status}, docs: ${docCount}, cost: $${costUsd}`);

    // 7️⃣ ROLLBACK TEST (dry-run check with internal API key)
    console.log("[PRE-GO-LIVE] 7/8 - Testing rollback capability...");
    try {
      const internalApiKey = Deno.env.get("INTERNAL_API_KEY");
      const supabaseUrl = Deno.env.get("SUPABASE_URL");
      
      if (!internalApiKey) {
        report.rollback_status = "FAIL";
        report.rollback_error = "Missing INTERNAL_API_KEY";
        console.error("[PRE-GO-LIVE] Rollback: Missing INTERNAL_API_KEY");
      } else {
        const rollbackRes = await fetch(
          `${supabaseUrl}/functions/v1/force-production-rollback`,
          {
            method: "POST",
            headers: {
              "x-api-key": internalApiKey,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              reason: "Pre-Go-Live validation test",
              dry_run: true
            })
          }
        );
        
        if (rollbackRes.ok) {
          const rollbackData = await rollbackRes.json();
          report.rollback_status = rollbackData?.success ? "PASS" : "FAIL";
          console.log(`[PRE-GO-LIVE] Rollback: ${report.rollback_status}`);
        } else {
          const errorText = await rollbackRes.text();
          report.rollback_status = "FAIL";
          report.rollback_error = `HTTP ${rollbackRes.status}: ${errorText.substring(0, 100)}`;
          console.error(`[PRE-GO-LIVE] Rollback: FAIL (${rollbackRes.status})`);
        }
      }
    } catch (e: any) {
      report.rollback_status = "FAIL";
      report.rollback_error = e.message || "Unknown rollback test error";
      console.error(`[PRE-GO-LIVE] Rollback test failed:`, e);
    }

    // 8️⃣ SYNTHÈSE
    console.log("[PRE-GO-LIVE] 8/8 - Generating summary...");
    const criticalChecks = [
      report.config_status === "PASS",
      report.ocr_status === "PASS",
      report.hds_status === "PASS",
      report.alerts_status === "PASS",
      report.rollback_status === "PASS"
    ];
    
    const allCriticalPass = criticalChecks.every(check => check === true);
    const twilioOk = report.twilio_status === "PASS" || report.twilio_status === "SKIP";
    const monitoringOk = report.monitoring_status === "PASS" || report.monitoring_status === "WARN";
    
    report.go_live_ready = allCriticalPass && twilioOk && monitoringOk;
    report.summary = report.go_live_ready 
      ? "✅ All systems PASS — System eligible for HDS Production Go Live"
      : "❌ Some checks failed — Go Live blocked";
    
    report.total_duration_ms = Date.now() - start;
    
    const checksStatus = {
      config: report.config_status,
      ocr: report.ocr_status,
      twilio: report.twilio_status,
      hds: report.hds_status,
      alerts: report.alerts_status,
      monitoring: report.monitoring_status,
      rollback: report.rollback_status
    };
    
    console.log("[PRE-GO-LIVE] Final status:", JSON.stringify(checksStatus));
    console.log(`[PRE-GO-LIVE] Go Live Ready: ${report.go_live_ready}`);

    // Log to production_pilot_runs
    await supabase.from("production_pilot_runs").insert({
      run_id: crypto.randomUUID(),
      pilot_lbm: cfg.PILOT_LBM_NAME || "pre-go-live-validator",
      status: report.go_live_ready ? "success" : "failure",
      report_json: report,
      created_at_utc: new Date().toISOString()
    });

    return new Response(
      JSON.stringify(report, null, 2),
      { 
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200
      }
    );

  } catch (error: any) {
    console.error("[PRE-GO-LIVE] Fatal error:", error);
    
    return new Response(
      JSON.stringify({
        error: "Pre-Go-Live validation failed",
        message: error.message,
        stack: error.stack,
        timestamp: new Date().toISOString()
      }),
      { 
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      }
    );
  }
});
