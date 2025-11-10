import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface HDSScoreResult {
  score: number;
  status: "HDS_COMPLIANT" | "HDS_WARNING" | "HDS_AT_RISK";
  metrics: {
    pii_sanitized_rate: number;
    archivage_status: string;
    cron_success_rate: number;
    alert_rate_critical: number;
    audit_errors_rate: number;
  };
  issues: string[];
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    console.log("🔍 Starting HDS quarterly audit check...");

    // Calculate current quarter
    const now = new Date();
    const quarter = Math.floor(now.getMonth() / 3) + 1;
    const year = now.getFullYear();
    const period = `${year}-Q${quarter}`;
    const quarterStart = new Date(year, (quarter - 1) * 3, 1);

    console.log(`📅 Period: ${period}, Start: ${quarterStart.toISOString()}`);

    // 1. Check PII sanitization rate
    const { data: pipelineEvents, error: pipelineError } = await supabase
      .from("pipeline_events")
      .select("_sanitized, doc_id")
      .gte("created_at_utc", quarterStart.toISOString());

    if (pipelineError) {
      console.error("Error fetching pipeline events:", pipelineError);
      throw pipelineError;
    }

    const totalEvents = pipelineEvents?.length || 0;
    const sanitizedEvents = pipelineEvents?.filter((e) => e._sanitized).length || 0;
    const pii_sanitized_rate = totalEvents > 0 ? (sanitizedEvents / totalEvents) * 100 : 100;

    console.log(`🔒 PII Sanitization: ${sanitizedEvents}/${totalEvents} = ${pii_sanitized_rate.toFixed(2)}%`);

    // 2. Check archivage status
    const { data: configs, error: configError } = await supabase
      .from("system_config")
      .select("config_key, config_value")
      .in("config_key", ["HDS_LOCKED", "HDS_CERTIFICATION_STATUS"]);

    if (configError) {
      console.error("Error fetching configs:", configError);
      throw configError;
    }

    const configMap = configs?.reduce((acc, item) => {
      acc[item.config_key] = item.config_value;
      return acc;
    }, {} as Record<string, string>) || {};

    const archivage_status = configMap.HDS_LOCKED === "true" ? "ACTIVE" : "INACTIVE";
    console.log(`📦 Archivage status: ${archivage_status}`);

    // 3. Check cron job success rate
    const { data: cronRuns } = await supabase.rpc("get_cron_runs", {
      limit_count: 100,
    }).select("*");

    const totalCronRuns = cronRuns?.length || 0;
    const successfulCronRuns = cronRuns?.filter((r: any) => r.status === "succeeded").length || 0;
    const cron_success_rate = totalCronRuns > 0 ? (successfulCronRuns / totalCronRuns) * 100 : 100;

    console.log(`⚙️ Cron success rate: ${successfulCronRuns}/${totalCronRuns} = ${cron_success_rate.toFixed(2)}%`);

    // 4. Check critical alerts rate
    const { data: alerts, error: alertError } = await supabase
      .from("system_alerts")
      .select("severity, resolved")
      .gte("created_at_utc", quarterStart.toISOString());

    if (alertError) {
      console.error("Error fetching alerts:", alertError);
      throw alertError;
    }

    const totalAlerts = alerts?.length || 0;
    const criticalAlerts = alerts?.filter((a) => a.severity === "critical" && !a.resolved).length || 0;
    const alert_rate_critical = criticalAlerts;

    console.log(`🚨 Critical alerts: ${criticalAlerts}/${totalAlerts}`);

    // 5. Check audit errors rate
    const { data: auditLogs, error: auditError } = await supabase
      .from("audit_logs")
      .select("success")
      .gte("created_at_utc", quarterStart.toISOString());

    if (auditError) {
      console.error("Error fetching audit logs:", auditError);
      throw auditError;
    }

    const totalAudits = auditLogs?.length || 0;
    const failedAudits = auditLogs?.filter((a) => !a.success).length || 0;
    const audit_errors_rate = totalAudits > 0 ? (failedAudits / totalAudits) * 100 : 0;

    console.log(`📊 Audit errors: ${failedAudits}/${totalAudits} = ${audit_errors_rate.toFixed(2)}%`);

    // Calculate HDS score
    let score = 100;
    const issues: string[] = [];

    // Deduct points based on criteria
    if (pii_sanitized_rate < 99) {
      const deduction = Math.min(20, (99 - pii_sanitized_rate) * 2);
      score -= deduction;
      issues.push(`PII sanitization rate below 99% (${pii_sanitized_rate.toFixed(2)}%)`);
    }

    if (archivage_status !== "ACTIVE") {
      score -= 15;
      issues.push("Archivage not active - HDS_LOCKED not set to true");
    }

    if (cron_success_rate < 95) {
      const deduction = Math.min(15, (95 - cron_success_rate) * 1.5);
      score -= deduction;
      issues.push(`Cron success rate below 95% (${cron_success_rate.toFixed(2)}%)`);
    }

    if (alert_rate_critical > 0) {
      score -= Math.min(20, alert_rate_critical * 5);
      issues.push(`${alert_rate_critical} unresolved critical alerts`);
    }

    if (audit_errors_rate > 1) {
      const deduction = Math.min(10, (audit_errors_rate - 1) * 5);
      score -= deduction;
      issues.push(`Audit errors rate above 1% (${audit_errors_rate.toFixed(2)}%)`);
    }

    score = Math.max(0, Math.round(score));

    // Determine status
    let status: "HDS_COMPLIANT" | "HDS_WARNING" | "HDS_AT_RISK";
    if (score >= 90) {
      status = "HDS_COMPLIANT";
    } else if (score >= 70) {
      status = "HDS_WARNING";
    } else {
      status = "HDS_AT_RISK";
    }

    console.log(`✅ Final score: ${score}/100 - Status: ${status}`);

    const scoreResult: HDSScoreResult = {
      score,
      status,
      metrics: {
        pii_sanitized_rate: Math.round(pii_sanitized_rate * 100) / 100,
        archivage_status,
        cron_success_rate: Math.round(cron_success_rate * 100) / 100,
        alert_rate_critical,
        audit_errors_rate: Math.round(audit_errors_rate * 100) / 100,
      },
      issues,
    };

    // Generate report
    const report = {
      version: "2.0",
      score,
      status,
      period,
      checked_at: now.toISOString(),
      auditor: "Automated HDS Quarterly Agent",
      metrics: scoreResult.metrics,
      issues: scoreResult.issues,
      compliance: {
        pii_sanitized: pii_sanitized_rate >= 99,
        archivage_active: archivage_status === "ACTIVE",
        cron_healthy: cron_success_rate >= 95,
        no_critical_alerts: alert_rate_critical === 0,
        audit_quality: audit_errors_rate <= 1,
      },
    };

    console.log("📝 Generated report:", JSON.stringify(report, null, 2));

    // Save to audit_reports table
    const { data: auditReport, error: insertError } = await supabase
      .from("audit_reports")
      .insert({
        score,
        date_execution: now.toISOString(),
        points_forts: issues.length === 0 ? ["All HDS criteria met"] : [],
        points_faibles: issues,
        metadata_json: {
          certification_type: "HDS_QUARTERLY",
          period,
          tag: "quarterly",
          automated: true,
          ...scoreResult.metrics,
        },
      })
      .select()
      .single();

    if (insertError) {
      console.error("Error saving audit report:", insertError);
      throw insertError;
    }

    console.log(`✅ Audit report saved with ID: ${auditReport.report_id}`);

    // Save to storage bucket hds-archive
    const archivePath = `${year}/Q${quarter}/audit_hds_quarterly_report_${year}_Q${quarter}.json`;
    const { error: uploadError } = await supabase.storage
      .from("hds-archive")
      .upload(archivePath, JSON.stringify(report, null, 2), {
        contentType: "application/json",
        upsert: true,
      });

    if (uploadError) {
      console.error("Error uploading to storage:", uploadError);
      // Don't throw - continue even if storage fails
    } else {
      console.log(`📦 Report archived to: hds-archive/${archivePath}`);
    }

    // Create alert if score dropped below 90
    if (score < 90) {
      const { error: alertInsertError } = await supabase
        .from("system_alerts")
        .insert({
          alert_type: "critical_urgency",
          severity: score < 70 ? "critical" : "warning",
          message: `Audit HDS trimestriel (${period}) détecte une baisse de conformité - Score: ${score}/100 - Status: ${status}`,
          metadata: {
            event_type: "HDS_SCORE_DROP",
            period,
            score,
            status,
            issues: scoreResult.issues,
            metrics: scoreResult.metrics,
            report_id: auditReport.report_id,
            requires_review: true,
          },
          resolved: false,
        });

      if (alertInsertError) {
        console.error("Error creating alert:", alertInsertError);
      } else {
        console.log(`🚨 Alert created for score drop: ${score}/100`);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        period,
        score,
        status,
        report_id: auditReport.report_id,
        archive_path: archivePath,
        alert_created: score < 90,
        message: `HDS quarterly audit completed for ${period}`,
        metrics: {
          pii_rate: scoreResult.metrics.pii_sanitized_rate,
          archivage_active: scoreResult.metrics.archivage_status === "ACTIVE",
          cron_rate: scoreResult.metrics.cron_success_rate,
          critical_alerts: scoreResult.metrics.alert_rate_critical,
          error_rate: scoreResult.metrics.audit_errors_rate,
        },
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("❌ Error in audit-hds-quarterly-check:", error);
    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage,
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
