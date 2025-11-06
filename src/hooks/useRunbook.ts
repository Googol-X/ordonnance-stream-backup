import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

export function useRunbook() {
  const [loading, setLoading] = useState(false);
  const [reports, setReports] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadReports = async () => {
    try {
      const { data, error } = await supabase
        .from("runbook_reports")
        .select("*")
        .order("created_at_utc", { ascending: false })
        .limit(20);

      if (error) throw error;
      setReports(data || []);
    } catch (err: any) {
      console.error("Error loading runbook reports:", err);
      throw err;
    }
  };

  const executeDailyChecks = async () => {
    try {
      setLoading(true);
      setError(null);
      
      const { data, error } = await supabase.functions.invoke("runbook-daily-checks");
      
      if (error) throw error;
      
      await loadReports();
      return data;
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const executeWeeklyChecks = async () => {
    try {
      setLoading(true);
      setError(null);
      
      const { data, error } = await supabase.functions.invoke("runbook-weekly-checks");
      
      if (error) throw error;
      
      await loadReports();
      return data;
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const executeMonthlyChecks = async () => {
    try {
      setLoading(true);
      setError(null);
      
      const { data, error } = await supabase.functions.invoke("runbook-monthly-checks");
      
      if (error) throw error;
      
      await loadReports();
      return data;
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, []);

  return {
    loading,
    error,
    reports,
    executeDailyChecks,
    executeWeeklyChecks,
    executeMonthlyChecks,
    refreshReports: loadReports,
  };
}
