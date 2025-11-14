import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { corsHeaders } from "../_shared/cors.ts";

// Retry utility with exponential backoff
async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  checkName: string,
  maxRetries: number = 3,
  baseDelayMs: number = 1000
): Promise<T> {
  let lastError: any;
  
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      if (attempt > 0) {
        const delayMs = baseDelayMs * Math.pow(2, attempt - 1);
        console.log(`[PRE-GO-LIVE][${checkName}] Retry attempt ${attempt}/${maxRetries} after ${delayMs}ms`);
        await new Promise(resolve => setTimeout(resolve, delayMs));
      }
      
      return await fn();
    } catch (error: any) {
      lastError = error;
      
      // Don't retry on authentication errors or invalid configurations
      const isRetryable = !error.message?.includes("401") && 
                         !error.message?.includes("403") &&
                         !error.message?.includes("Missing") &&
                         !error.message?.includes("Invalid");
      
      if (!isRetryable || attempt === maxRetries) {
        console.error(`[PRE-GO-LIVE][${checkName}] Failed after ${attempt + 1} attempts:`, error.message);
        throw error;
      }
      
      console.warn(`[PRE-GO-LIVE][${checkName}] Attempt ${attempt + 1} failed, will retry:`, error.message);
    }
  }
  
  throw lastError;
}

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

    // 2️⃣ OCR TEST (with retry)
    console.log("[PRE-GO-LIVE] 2/8 - Testing OCR...");
    const ocrStart = Date.now();
    try {
      const ocrResult = await retryWithBackoff(async () => {
        const { data: ocrTest, error: ocrError } = await supabase.functions.invoke('test-ocr-real', {
          body: { test_mode: true }
        });
        
        if (ocrError) {
          throw new Error(ocrError.message || "OCR function error");
        }
        
        if (!ocrTest || typeof ocrTest.confidence !== 'number') {
          throw new Error("No OCR data returned or invalid format");
        }
        
        return ocrTest;
      }, "OCR", 3, 2000);
      
      report.ocr_status = ocrResult.confidence >= 0.85 ? "PASS" : "FAIL";
      report.ocr_confidence = ocrResult.confidence;
      report.ocr_latency_ms = Date.now() - ocrStart;
      console.log(`[PRE-GO-LIVE] OCR: ${report.ocr_status}, confidence: ${ocrResult.confidence}`);
    } catch (e: any) {
      report.ocr_status = "FAIL";
      report.ocr_error = e.message || "Unknown OCR error";
      report.ocr_confidence = 0;
      report.ocr_latency_ms = Date.now() - ocrStart;
      console.error(`[PRE-GO-LIVE] OCR failed after retries:`, e);
    }

    // 3️⃣ TWILIO TEST (with retry, connectivity check only - no SMS sent)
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
        await retryWithBackoff(async () => {
          const twilioAccountCheck = await fetch(
            `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}.json`,
            {
              headers: {
                Authorization: `Basic ${btoa(twilioSid + ":" + twilioToken)}`,
              },
            }
          );
          
          if (!twilioAccountCheck.ok) {
            const errorText = await twilioAccountCheck.text();
            throw new Error(`HTTP ${twilioAccountCheck.status}: ${errorText.substring(0, 100)}`);
          }
          
          report.twilio_status = "PASS";
          report.twilio_reason = "Twilio credentials verified (no SMS sent)";
          console.log("[PRE-GO-LIVE] Twilio: PASS (connectivity verified)");
        }, "Twilio", 2, 1500);
        
        report.twilio_latency_ms = Date.now() - smsStart;
      }
    } catch (e: any) {
      report.twilio_status = "FAIL";
      report.twilio_error = e.message || "Unknown Twilio error";
      report.twilio_latency_ms = Date.now() - smsStart;
      console.error(`[PRE-GO-LIVE] Twilio failed after retries:`, e);
    }

    // 4️⃣ HDS VALIDATION (with retry)
    console.log("[PRE-GO-LIVE] 4/8 - Validating HDS compliance...");
    const hdsStart = Date.now();
    try {
      const internalApiKey = Deno.env.get("INTERNAL_API_KEY");
      
      const hdsResult = await retryWithBackoff(async () => {
        const { data: hdsData, error: hdsError } = await supabase.functions.invoke(
          'hds-go-live-orchestrator',
          { 
            body: { phase: 'validate_only', dry_run: true },
            headers: {
              'x-api-key': internalApiKey || ''
            }
          }
        );
        
        if (hdsError) {
          throw new Error(hdsError.message || "HDS validation function error");
        }
        
        if (!hdsData || typeof hdsData.validation?.overall_score !== 'number') {
          throw new Error("Invalid HDS response format or missing score");
        }
        
        return hdsData;
      }, "HDS", 2, 2000);
      
      const hdsScore = hdsResult.validation.overall_score;
      report.hds_status = hdsScore >= 90 ? "PASS" : "FAIL";
      report.hds_score = hdsScore;
      report.hds_details = hdsResult.validation;
      report.hds_latency_ms = Date.now() - hdsStart;
      console.log(`[PRE-GO-LIVE] HDS: ${report.hds_status}, score: ${hdsScore}`);
    } catch (e: any) {
      report.hds_status = "FAIL";
      report.hds_error = e.message || "Unknown HDS validation error";
      report.hds_score = 0;
      report.hds_latency_ms = Date.now() - hdsStart;
      console.error(`[PRE-GO-LIVE] HDS failed after retries:`, e);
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

    // 7️⃣ ROLLBACK TEST (with retry, dry-run check with internal API key)
    console.log("[PRE-GO-LIVE] 7/8 - Testing rollback capability...");
    const rollbackStart = Date.now();
    try {
      const internalApiKey = Deno.env.get("INTERNAL_API_KEY");
      
      if (!internalApiKey) {
        report.rollback_status = "FAIL";
        report.rollback_error = "Missing INTERNAL_API_KEY";
        console.error("[PRE-GO-LIVE] Rollback: Missing INTERNAL_API_KEY");
      } else {
        console.log("[PRE-GO-LIVE] Testing rollback with internal API key...");
        await retryWithBackoff(async () => {
          const rollbackRes = await fetch(
            `${supabaseUrl}/functions/v1/force-production-rollback`,
            {
              method: "POST",
              headers: {
                "x-api-key": internalApiKey,
                "Content-Type": "application/json",
                "apikey": Deno.env.get('SUPABASE_ANON_KEY') || ""
              },
              body: JSON.stringify({
                reason: "Pre-Go-Live validation test",
                dry_run: true
              })
            }
          );
          
          console.log(`[PRE-GO-LIVE] Rollback response status: ${rollbackRes.status}`);
          
          if (!rollbackRes.ok) {
            const errorText = await rollbackRes.text();
            console.error(`[PRE-GO-LIVE] Rollback failed with ${rollbackRes.status}: ${errorText.substring(0, 200)}`);
            throw new Error(`HTTP ${rollbackRes.status}: ${errorText.substring(0, 100)}`);
          }
          
          const rollbackData = await rollbackRes.json();
          if (!rollbackData?.success) {
            throw new Error("Rollback function returned success=false");
          }
          
          report.rollback_status = "PASS";
          report.rollback_latency_ms = Date.now() - rollbackStart;
          console.log(`[PRE-GO-LIVE] Rollback: PASS`);
        }, "Rollback", 2, 1500);
      }
    } catch (e: any) {
      report.rollback_status = "FAIL";
      report.rollback_error = e.message || "Unknown rollback test error";
      report.rollback_latency_ms = Date.now() - rollbackStart;
      console.error(`[PRE-GO-LIVE] Rollback test failed after retries:`, e);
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
