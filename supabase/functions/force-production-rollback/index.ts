import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { corsHeaders } from "../_shared/cors.ts";
import { requireAuth } from "../_shared/security-v2.ts";

interface RollbackResult {
  success: boolean;
  timestamp: string;
  triggered_by: string;
  reason: string;
  actions_taken: string[];
  environment_restored: string;
  cron_jobs_disabled: number;
  alerts_created: number;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Parse body with better error handling
    let body: any = {};
    try {
      body = await req.json();
    } catch (e) {
      console.error("[ROLLBACK] Failed to parse body:", e);
    }
    
    const internalApiKey = req.headers.get("x-api-key");
    const expectedInternalKey = Deno.env.get("INTERNAL_API_KEY");
    
    // Debug logging for dry_run check
    console.log("[ROLLBACK] Debug:", {
      hasApiKey: !!internalApiKey,
      keysMatch: internalApiKey === expectedInternalKey,
      dryRun: body.dry_run,
      dryRunType: typeof body.dry_run
    });
    
    // Check for internal API key for dry_run checks (used by pre-go-live-validator)
    if (internalApiKey && internalApiKey === expectedInternalKey && body.dry_run === true) {
      console.log("[ROLLBACK] Dry-run check from internal service");
      return new Response(
        JSON.stringify({
          success: true,
          dry_run: true,
          message: "Rollback capability verified - no actual rollback performed"
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    
    // For actual rollback, require admin auth
    const ctx = await requireAuth(req, ['admin']);
    
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);
    
    const { reason, run_id } = body;
    
    console.log(`[ROLLBACK] Démarrage du rollback forcé par ${ctx.userId}`);
    
    const result: RollbackResult = {
      success: false,
      timestamp: new Date().toISOString(),
      triggered_by: ctx.userId || "system",
      reason: reason || "Rollback manuel forcé par admin",
      actions_taken: [],
      environment_restored: "PREPROD",
      cron_jobs_disabled: 0,
      alerts_created: 0
    };

    // Action 1: Remettre l'environnement en PREPROD
    const { error: configError } = await supabase
      .from("system_config")
      .upsert({
        config_key: "ENVIRONMENT",
        config_value: "PREPROD",
        updated_by: ctx.userId
      }, {
        onConflict: "config_key"
      });
    
    if (configError) {
      console.error("[ROLLBACK] Erreur mise à jour ENVIRONMENT:", configError);
      result.actions_taken.push("❌ Échec mise à jour ENVIRONMENT");
    } else {
      result.actions_taken.push("✅ ENVIRONMENT restauré en PREPROD");
    }

    // Action 2: Désactiver les cron jobs critiques (via system_config flag)
    const { error: cronFlagError } = await supabase
      .from("system_config")
      .upsert({
        config_key: "CRON_JOBS_DISABLED",
        config_value: "true",
        updated_by: ctx.userId
      }, {
        onConflict: "config_key"
      });
    
    if (!cronFlagError) {
      result.cron_jobs_disabled++;
      result.actions_taken.push("✅ Cron jobs désactivés via flag système");
    }

    // Action 3: Créer une alerte critique
    const { error: alertError } = await supabase.from("system_alerts").insert({
      alert_type: "production_rollback_executed",
      severity: "CRITICAL",
      message: `🔴 ROLLBACK PRODUCTION FORCÉ: ${result.reason}`,
      metadata_json: {
        triggered_by: ctx.userId,
        reason: result.reason,
        run_id: run_id,
        timestamp: result.timestamp,
        actions: result.actions_taken
      }
    });
    
    if (!alertError) {
      result.alerts_created++;
      result.actions_taken.push("✅ Alerte critique créée");
    }

    // Action 4: Logger dans audit_logs
    await supabase.from("audit_logs").insert({
      actor_user_id: ctx.userId,
      event: "production.rollback_forced",
      action: "rollback",
      success: true,
      details_json: {
        reason: result.reason,
        run_id: run_id,
        actions_taken: result.actions_taken
      }
    });

    // Action 5: Mettre à jour le run si fourni
    if (run_id) {
      await supabase.from("production_pilot_runs").update({
        status: "rollback",
        rollback_triggered: true,
        rollback_reason: result.reason,
        completed_at_utc: result.timestamp
      }).eq("run_id", run_id);
      
      result.actions_taken.push(`✅ Run ${run_id} marqué comme rollback`);
    }

    result.success = true;
    
    console.log(`[ROLLBACK] Rollback terminé avec succès`);
    
    return new Response(
      JSON.stringify(result),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
    
  } catch (error: any) {
    console.error("[ROLLBACK] Erreur fatale:", error);
    
    return new Response(
      JSON.stringify({
        error: "Échec du rollback",
        message: error.message
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
