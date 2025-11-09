import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import Papa from "papaparse";

function tryJson(v: any): string[] {
  if (Array.isArray(v)) return v;
  if (typeof v !== "string") throw new Error("Champ JSON vide ou invalide");
  const s = v.trim();
  if (s === "") throw new Error("Champ JSON vide");
  return JSON.parse(s);
}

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
      
      const parseResult = Papa.parse(text, {
        header: true,
        skipEmptyLines: true,
        quoteChar: '"',
        escapeChar: '"',
        dynamicTyping: false,
      });

      if (parseResult.errors.length > 0) {
        throw new Error(`Erreur parsing CSV: ${parseResult.errors[0].message}`);
      }

      const oraclesToInsert: any[] = [];
      const errors: string[] = [];

      for (let i = 0; i < parseResult.data.length; i++) {
        const row: any = parseResult.data[i];
        const lineNum = i + 2;

        try {
          const doc_id = row.doc_id?.trim();
          if (!doc_id) {
            errors.push(`Ligne ${lineNum}: doc_id manquant`);
            continue;
          }

          let expected_tests: string[];
          try {
            expected_tests = tryJson(row.tests_attendus);
            if (!Array.isArray(expected_tests) || expected_tests.length === 0) {
              throw new Error("Doit être un tableau non-vide");
            }
          } catch (e: any) {
            errors.push(`Ligne ${lineNum} (${doc_id}): tests_attendus invalide - ${e.message}`);
            continue;
          }

          let expected_consignes: string[];
          try {
            expected_consignes = tryJson(row.consignes_attendues);
            if (!Array.isArray(expected_consignes) || expected_consignes.length === 0) {
              throw new Error("Doit être un tableau non-vide");
            }
          } catch (e: any) {
            errors.push(`Ligne ${lineNum} (${doc_id}): consignes_attendues invalide - ${e.message}`);
            continue;
          }

          const urgence = (row.urgence_attendue || "").trim().toUpperCase();
          const validUrgences = ["U0", "U1", "U2", "U3", ""];
          if (!validUrgences.includes(urgence)) {
            errors.push(`Ligne ${lineNum} (${doc_id}): urgence_attendue invalide "${urgence}" (doit être U0/U1/U2/U3 ou vide)`);
            continue;
          }

          oraclesToInsert.push({
            doc_id,
            expected_tests,
            expected_consignes,
            expected_urgence: urgence || null,
            metadata: {},
          });

        } catch (error: any) {
          errors.push(`Ligne ${lineNum}: erreur inattendue - ${error.message}`);
        }
      }

      if (errors.length > 0) {
        toast({
          title: "⚠️ Erreurs de validation",
          description: errors.slice(0, 3).join("\n") + (errors.length > 3 ? `\n... et ${errors.length - 3} autres erreurs` : ""),
          variant: "destructive",
        });
      }

      if (oraclesToInsert.length > 0) {
        const { error } = await supabase
          .from("pilot_oracles")
          .upsert(oraclesToInsert, { onConflict: "doc_id" });

        if (error) throw error;

        toast({
          title: "✅ Oracles importés",
          description: `${oraclesToInsert.length} oracle(s) ajouté(s) ou mis à jour${errors.length > 0 ? ` (${errors.length} erreur(s))` : ""}`,
        });

        await loadOracles();
      } else if (errors.length > 0) {
        throw new Error("Aucun oracle valide à importer");
      }

    } catch (error: any) {
      console.error("Erreur import oracles:", error);
      toast({
        title: "❌ Échec de l'import",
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
