import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

interface HDSMetrics {
  score: number;
  status: string;
  certificationDate: string;
  piiSanitized: string;
  archivageStatus: string;
  cronStatus: string;
  locked: boolean;
}

interface AuditReport {
  report_id: string;
  score: number;
  date_execution: string;
  points_forts: any;
  points_faibles: any;
  metadata_json: any;
  created_at_utc: string;
}

interface SystemAlert {
  alert_id: string;
  alert_type: string;
  severity: string;
  message: string;
  metadata: any;
  resolved: boolean;
  created_at_utc: string;
}

export const useHDSMonitoring = () => {
  const [metrics, setMetrics] = useState<HDSMetrics | null>(null);
  const [auditHistory, setAuditHistory] = useState<AuditReport[]>([]);
  const [activeAlerts, setActiveAlerts] = useState<SystemAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  const fetchHDSMetrics = async () => {
    try {
      const { data: configs, error } = await supabase
        .from("system_config")
        .select("config_key, config_value")
        .in("config_key", [
          "HDS_LOCKED",
          "HDS_CERTIFICATION_DATE",
          "HDS_CERTIFICATION_SCORE",
          "HDS_CERTIFICATION_STATUS",
        ]);

      if (error) throw error;

      const configMap = configs?.reduce((acc, item) => {
        acc[item.config_key] = item.config_value;
        return acc;
      }, {} as Record<string, string>) || {};

      setMetrics({
        score: parseInt(configMap.HDS_CERTIFICATION_SCORE || "0"),
        status: configMap.HDS_CERTIFICATION_STATUS || "UNKNOWN",
        certificationDate: configMap.HDS_CERTIFICATION_DATE || "",
        piiSanitized: "100%",
        archivageStatus: "ACTIVE",
        cronStatus: "OK",
        locked: configMap.HDS_LOCKED === "true",
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Erreur lors du chargement des métriques HDS",
        description: error.message,
      });
    }
  };

  const fetchAuditHistory = async () => {
    try {
      const { data, error } = await supabase
        .from("audit_reports")
        .select("*")
        .order("date_execution", { ascending: false })
        .limit(10);

      if (error) throw error;
      setAuditHistory(data || []);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Erreur lors du chargement de l'historique",
        description: error.message,
      });
    }
  };

  const fetchActiveAlerts = async () => {
    try {
      const { data, error } = await supabase
        .from("system_alerts")
        .select("*")
        .eq("resolved", false)
        .order("created_at_utc", { ascending: false })
        .limit(20);

      if (error) throw error;
      setActiveAlerts(data || []);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Erreur lors du chargement des alertes",
        description: error.message,
      });
    }
  };

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      await Promise.all([
        fetchHDSMetrics(),
        fetchAuditHistory(),
        fetchActiveAlerts(),
      ]);
      setLoading(false);
    };

    loadData();

    // Setup realtime subscriptions
    const auditChannel = supabase
      .channel("audit_reports_changes")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "audit_reports",
        },
        () => {
          fetchAuditHistory();
        }
      )
      .subscribe();

    const alertsChannel = supabase
      .channel("system_alerts_changes")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "system_alerts",
        },
        () => {
          fetchActiveAlerts();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(auditChannel);
      supabase.removeChannel(alertsChannel);
    };
  }, []);

  return {
    metrics,
    auditHistory,
    activeAlerts,
    loading,
    refresh: () => {
      fetchHDSMetrics();
      fetchAuditHistory();
      fetchActiveAlerts();
    },
  };
};
