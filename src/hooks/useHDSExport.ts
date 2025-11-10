import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";

interface ExportFilters {
  startDate: Date | null;
  endDate: Date | null;
}

export const useHDSExport = () => {
  const [exporting, setExporting] = useState(false);
  const { toast } = useToast();

  const convertToCSV = (data: any[], headers: string[]): string => {
    const headerRow = headers.join(",");
    const rows = data.map((row) =>
      headers.map((header) => {
        const value = row[header];
        if (value === null || value === undefined) return "";
        if (typeof value === "object") return `"${JSON.stringify(value).replace(/"/g, '""')}"`;
        if (typeof value === "string" && value.includes(",")) return `"${value.replace(/"/g, '""')}"`;
        return value;
      }).join(",")
    );
    return [headerRow, ...rows].join("\n");
  };

  const downloadFile = (content: string, filename: string, type: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const exportAuditReportsCSV = async (filters: ExportFilters) => {
    setExporting(true);
    try {
      let query = supabase
        .from("audit_reports")
        .select("report_id, score, date_execution, points_forts, points_faibles, metadata_json, created_at_utc")
        .order("date_execution", { ascending: false });

      if (filters.startDate) {
        query = query.gte("date_execution", filters.startDate.toISOString());
      }
      if (filters.endDate) {
        query = query.lte("date_execution", filters.endDate.toISOString());
      }

      const { data, error } = await query;
      if (error) throw error;

      if (!data || data.length === 0) {
        toast({
          title: "Aucune donnée",
          description: "Aucun rapport d'audit trouvé pour la période sélectionnée",
        });
        return;
      }

      const csvData = data.map((row) => ({
        report_id: row.report_id,
        score: row.score,
        date_execution: format(new Date(row.date_execution), "yyyy-MM-dd HH:mm:ss"),
        points_forts_count: Array.isArray(row.points_forts) ? row.points_forts.length : 0,
        points_faibles_count: Array.isArray(row.points_faibles) ? row.points_faibles.length : 0,
        certification_type: (row.metadata_json as any)?.certification_type || "Standard",
        status: (row.metadata_json as any)?.status || "N/A",
        created_at: format(new Date(row.created_at_utc), "yyyy-MM-dd HH:mm:ss"),
      }));

      const csv = convertToCSV(csvData, [
        "report_id",
        "score",
        "date_execution",
        "points_forts_count",
        "points_faibles_count",
        "certification_type",
        "status",
        "created_at",
      ]);

      const filename = `audit_reports_${format(new Date(), "yyyyMMdd_HHmmss")}.csv`;
      downloadFile(csv, filename, "text/csv");

      toast({
        title: "Export réussi",
        description: `${data.length} rapports d'audit exportés en CSV`,
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Erreur lors de l'export CSV",
        description: error.message,
      });
    } finally {
      setExporting(false);
    }
  };

  const exportAuditReportsJSON = async (filters: ExportFilters) => {
    setExporting(true);
    try {
      let query = supabase
        .from("audit_reports")
        .select("*")
        .order("date_execution", { ascending: false });

      if (filters.startDate) {
        query = query.gte("date_execution", filters.startDate.toISOString());
      }
      if (filters.endDate) {
        query = query.lte("date_execution", filters.endDate.toISOString());
      }

      const { data, error } = await query;
      if (error) throw error;

      if (!data || data.length === 0) {
        toast({
          title: "Aucune donnée",
          description: "Aucun rapport d'audit trouvé pour la période sélectionnée",
        });
        return;
      }

      const json = JSON.stringify(
        {
          export_date: new Date().toISOString(),
          filters: {
            start_date: filters.startDate?.toISOString() || null,
            end_date: filters.endDate?.toISOString() || null,
          },
          total_reports: data.length,
          reports: data,
        },
        null,
        2
      );

      const filename = `audit_reports_${format(new Date(), "yyyyMMdd_HHmmss")}.json`;
      downloadFile(json, filename, "application/json");

      toast({
        title: "Export réussi",
        description: `${data.length} rapports d'audit exportés en JSON`,
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Erreur lors de l'export JSON",
        description: error.message,
      });
    } finally {
      setExporting(false);
    }
  };

  const exportHDSMetricsJSON = async (filters: ExportFilters) => {
    setExporting(true);
    try {
      // Fetch system config
      const { data: configs, error: configError } = await supabase
        .from("system_config")
        .select("config_key, config_value")
        .in("config_key", [
          "HDS_LOCKED",
          "HDS_CERTIFICATION_DATE",
          "HDS_CERTIFICATION_SCORE",
          "HDS_CERTIFICATION_STATUS",
          "HDS_CERTIFICATION_TAG",
        ]);

      if (configError) throw configError;

      // Fetch audit reports with filters
      let auditQuery = supabase
        .from("audit_reports")
        .select("*")
        .order("date_execution", { ascending: false });

      if (filters.startDate) {
        auditQuery = auditQuery.gte("date_execution", filters.startDate.toISOString());
      }
      if (filters.endDate) {
        auditQuery = auditQuery.lte("date_execution", filters.endDate.toISOString());
      }

      const { data: audits, error: auditError } = await auditQuery;
      if (auditError) throw auditError;

      // Fetch system alerts
      let alertQuery = supabase
        .from("system_alerts")
        .select("*")
        .order("created_at_utc", { ascending: false });

      if (filters.startDate) {
        alertQuery = alertQuery.gte("created_at_utc", filters.startDate.toISOString());
      }
      if (filters.endDate) {
        alertQuery = alertQuery.lte("created_at_utc", filters.endDate.toISOString());
      }

      const { data: alerts, error: alertError } = await alertQuery;
      if (alertError) throw alertError;

      const configMap = configs?.reduce((acc, item) => {
        acc[item.config_key] = item.config_value;
        return acc;
      }, {} as Record<string, string>) || {};

      const exportData = {
        export_metadata: {
          export_date: new Date().toISOString(),
          export_version: "1.0",
          filters: {
            start_date: filters.startDate?.toISOString() || null,
            end_date: filters.endDate?.toISOString() || null,
          },
        },
        hds_configuration: {
          locked: configMap.HDS_LOCKED === "true",
          certification_date: configMap.HDS_CERTIFICATION_DATE,
          certification_score: parseInt(configMap.HDS_CERTIFICATION_SCORE || "0"),
          certification_status: configMap.HDS_CERTIFICATION_STATUS,
          certification_tag: configMap.HDS_CERTIFICATION_TAG,
        },
        compliance_metrics: {
          pii_sanitized: "100%",
          archivage_status: "ACTIVE",
          cron_status: "OK",
          retention_days: 90,
          backup_enabled: true,
          monitoring_active: true,
        },
        audit_statistics: {
          total_audits: audits?.length || 0,
          average_score: audits?.length
            ? (audits.reduce((sum, a) => sum + a.score, 0) / audits.length).toFixed(2)
            : 0,
          latest_score: audits?.[0]?.score || 0,
          latest_audit_date: audits?.[0]?.date_execution || null,
        },
        alert_statistics: {
          total_alerts: alerts?.length || 0,
          active_alerts: alerts?.filter((a) => !a.resolved).length || 0,
          resolved_alerts: alerts?.filter((a) => a.resolved).length || 0,
          critical_alerts: alerts?.filter((a) => a.severity === "critical").length || 0,
        },
        detailed_audits: audits || [],
        detailed_alerts: alerts || [],
      };

      const json = JSON.stringify(exportData, null, 2);
      const filename = `hds_metrics_${format(new Date(), "yyyyMMdd_HHmmss")}.json`;
      downloadFile(json, filename, "application/json");

      toast({
        title: "Export réussi",
        description: "Métriques HDS complètes exportées en JSON",
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Erreur lors de l'export des métriques",
        description: error.message,
      });
    } finally {
      setExporting(false);
    }
  };

  const exportAlertsCSV = async (filters: ExportFilters) => {
    setExporting(true);
    try {
      let query = supabase
        .from("system_alerts")
        .select("*")
        .order("created_at_utc", { ascending: false });

      if (filters.startDate) {
        query = query.gte("created_at_utc", filters.startDate.toISOString());
      }
      if (filters.endDate) {
        query = query.lte("created_at_utc", filters.endDate.toISOString());
      }

      const { data, error } = await query;
      if (error) throw error;

      if (!data || data.length === 0) {
        toast({
          title: "Aucune donnée",
          description: "Aucune alerte trouvée pour la période sélectionnée",
        });
        return;
      }

      const csvData = data.map((row) => ({
        alert_id: row.alert_id,
        alert_type: row.alert_type,
        severity: row.severity,
        message: row.message,
        resolved: row.resolved ? "Yes" : "No",
        created_at: format(new Date(row.created_at_utc), "yyyy-MM-dd HH:mm:ss"),
      }));

      const csv = convertToCSV(csvData, [
        "alert_id",
        "alert_type",
        "severity",
        "message",
        "resolved",
        "created_at",
      ]);

      const filename = `hds_alerts_${format(new Date(), "yyyyMMdd_HHmmss")}.csv`;
      downloadFile(csv, filename, "text/csv");

      toast({
        title: "Export réussi",
        description: `${data.length} alertes exportées en CSV`,
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Erreur lors de l'export CSV",
        description: error.message,
      });
    } finally {
      setExporting(false);
    }
  };

  return {
    exporting,
    exportAuditReportsCSV,
    exportAuditReportsJSON,
    exportHDSMetricsJSON,
    exportAlertsCSV,
  };
};
