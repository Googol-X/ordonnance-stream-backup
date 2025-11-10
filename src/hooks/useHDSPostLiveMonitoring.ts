import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface HDSMonitoringReport {
  id: string;
  created_at: string;
  score: number;
  pii_sanitization_rate: number;
  cron_success_rate: number;
  audit_errors_rate: number;
  alerts_count: number;
  report_json: any;
  environment: string;
}

export function useHDSPostLiveMonitoring() {
  const [loading, setLoading] = useState(false);
  const [reports, setReports] = useState<HDSMonitoringReport[]>([]);
  const [latestScore, setLatestScore] = useState<number | null>(null);
  const [trendData, setTrendData] = useState<any[]>([]);

  const fetchReports = async (days: number = 7) => {
    try {
      setLoading(true);
      
      const daysAgo = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

      const { data, error } = await supabase
        .from('hds_monitoring_reports')
        .select('*')
        .gte('created_at', daysAgo)
        .order('created_at', { ascending: false });

      if (error) throw error;

      setReports(data || []);
      
      if (data && data.length > 0) {
        setLatestScore(data[0].score);
        
        // Prepare trend data for charts
        const trend = data.reverse().map(r => ({
          date: new Date(r.created_at).toLocaleDateString(),
          score: r.score,
          pii_rate: r.pii_sanitization_rate,
          cron_rate: r.cron_success_rate,
          alerts: r.alerts_count
        }));
        
        setTrendData(trend);
      }

    } catch (err: any) {
      console.error("Error fetching HDS reports:", err);
      toast.error(`Erreur: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const triggerManualCheck = async () => {
    try {
      setLoading(true);
      toast.info("🔍 Lancement de la vérification HDS...");

      const { data, error } = await supabase.functions.invoke('hds-postlive-monitor');

      if (error) throw error;

      toast.success(`✅ Score HDS: ${data.report.score}/100`);
      
      // Refresh reports
      await fetchReports();

      return data;

    } catch (err: any) {
      console.error("Error triggering HDS check:", err);
      toast.error(`Erreur: ${err.message}`);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReports();
  }, []);

  return {
    loading,
    reports,
    latestScore,
    trendData,
    fetchReports,
    triggerManualCheck
  };
}
