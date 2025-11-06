import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

export function useGDPR() {
  const [registre, setRegistre] = useState<any>(null);
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);

      const [registreRes, reportsRes] = await Promise.all([
        supabase
          .from("registre_rgpd")
          .select("*")
          .eq("traitement", "Lecture ordonnance automatisée")
          .maybeSingle(),
        supabase
          .from("gdpr_reports")
          .select("*")
          .order("report_date", { ascending: false })
          .limit(30),
      ]);

      if (registreRes.error) throw registreRes.error;
      if (reportsRes.error) throw reportsRes.error;

      setRegistre(registreRes.data);
      setReports(reportsRes.data || []);
    } catch (err: any) {
      console.error("Error loading GDPR data:", err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const runPurge = async () => {
    try {
      const { data, error } = await supabase.functions.invoke("purge-sensitive-data");
      if (error) throw error;
      return data;
    } catch (err: any) {
      console.error("Error running purge:", err);
      throw err;
    }
  };

  const runScan = async () => {
    try {
      const { data, error } = await supabase.functions.invoke("gdpr-scan");
      if (error) throw error;
      await loadData(); // Reload reports
      return data;
    } catch (err: any) {
      console.error("Error running scan:", err);
      throw err;
    }
  };

  const updateRegistre = async () => {
    try {
      const { data, error } = await supabase.functions.invoke("update-registre");
      if (error) throw error;
      await loadData();
      return data;
    } catch (err: any) {
      console.error("Error updating registre:", err);
      throw err;
    }
  };

  const exportRegistre = async () => {
    try {
      const { data, error } = await supabase.functions.invoke("export-registre");
      if (error) throw error;
      
      // Download as JSON file
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `registre_rgpd_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      
      return data;
    } catch (err: any) {
      console.error("Error exporting registre:", err);
      throw err;
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  return {
    registre,
    reports,
    loading,
    error,
    refreshData: loadData,
    runPurge,
    runScan,
    updateRegistre,
    exportRegistre,
  };
}
