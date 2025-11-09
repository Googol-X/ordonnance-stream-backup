import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

export interface DailyKPI {
  snapshot_id: string;
  run_id: string;
  snapshot_date: string;
  docs_processed: number;
  pass_rate: number | null;
  avg_confidence: number | null;
  consignes_count_avg: number | null;
  latency_p95_ms: number | null;
  latency_avg_ms: number | null;
  no_pii_in_logs: boolean;
  urgence_match_rate: number | null;
  oracle_accuracy_tests: number | null;
  oracle_accuracy_consignes: number | null;
  channel_stats: any;
  anomalies: any;
  created_at_utc: string;
}

export interface Oracle {
  oracle_id: string;
  doc_id: string;
  expected_tests: any;
  expected_consignes: any;
  expected_urgence: string | null;
  metadata: any;
  created_at_utc: string;
}

export const usePilotDashboard = () => {
  const [loading, setLoading] = useState(false);
  const [dailyKPIs, setDailyKPIs] = useState<DailyKPI[]>([]);
  const [oracles, setOracles] = useState<Oracle[]>([]);
  const { toast } = useToast();

  const loadDailyKPIs = async (runId: string) => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("pilot_kpis_daily")
        .select("*")
        .eq("run_id", runId)
        .order("snapshot_date", { ascending: false });

      if (error) throw error;
      setDailyKPIs(data || []);
    } catch (error: any) {
      console.error("Erreur chargement KPIs:", error);
      toast({
        title: "Erreur",
        description: "Impossible de charger les KPIs journaliers",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const computeDailyCheck = async (runId: string, targetDate?: string) => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("pilot-daily-check", {
        body: { run_id: runId, target_date: targetDate },
      });

      if (error) throw error;

      toast({
        title: "✅ Check quotidien effectué",
        description: `${data.kpis?.docs_processed || 0} documents analysés`,
      });

      await loadDailyKPIs(runId);
      return data;
    } catch (error: any) {
      console.error("Erreur check quotidien:", error);
      toast({
        title: "Erreur",
        description: error.message || "Échec du check quotidien",
        variant: "destructive",
      });
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const loadOracles = async () => {
    try {
      const { data, error } = await supabase
        .from("pilot_oracles")
        .select("*")
        .order("created_at_utc", { ascending: false });

      if (error) throw error;
      setOracles(data || []);
    } catch (error: any) {
      console.error("Erreur chargement oracles:", error);
    }
  };

  const uploadOracles = async (file: File) => {
    setLoading(true);
    try {
      const text = await file.text();
      const lines = text.split("\n").filter(Boolean);
      const headers = lines[0].split(",").map((h) => h.trim());

      const oraclesToInsert: any[] = [];

      for (let i = 1; i < lines.length; i++) {
        const values = lines[i].split(",").map((v) => v.trim());
        const row: Record<string, string> = {};
        headers.forEach((h, idx) => {
          row[h] = values[idx] || "";
        });

        oraclesToInsert.push({
          doc_id: row.doc_id || row.DOC_ID,
          expected_tests: row.tests_attendus
            ? JSON.parse(row.tests_attendus)
            : [],
          expected_consignes: row.consignes_attendues
            ? JSON.parse(row.consignes_attendues)
            : [],
          expected_urgence: row.urgence_attendue || null,
          metadata: {},
        });
      }

      const { error } = await supabase
        .from("pilot_oracles")
        .insert(oraclesToInsert);

      if (error) throw error;

      toast({
        title: "✅ Oracles importés",
        description: `${oraclesToInsert.length} oracles ajoutés`,
      });

      await loadOracles();
    } catch (error: any) {
      console.error("Erreur import oracles:", error);
      toast({
        title: "Erreur",
        description: error.message || "Échec de l'import",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const exportDailyJSON = async (kpi: DailyKPI) => {
    try {
      const blob = new Blob([JSON.stringify(kpi, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `pilot-${kpi.snapshot_date}.json`;
      a.click();
      URL.revokeObjectURL(url);

      toast({
        title: "✅ Export réussi",
        description: `Fichier pilot-${kpi.snapshot_date}.json téléchargé`,
      });
    } catch (error: any) {
      console.error("Erreur export:", error);
      toast({
        title: "Erreur",
        description: "Échec de l'export",
        variant: "destructive",
      });
    }
  };

  return {
    loading,
    dailyKPIs,
    oracles,
    loadDailyKPIs,
    computeDailyCheck,
    loadOracles,
    uploadOracles,
    exportDailyJSON,
  };
};
