import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

interface OCRCostSummary {
  documents_used: number;
  free_remaining: number;
  cost_usd: number;
  usage_pct: number;
  status: string;
  alerts_active: number;
}

export function useOCRCostSummary() {
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<OCRCostSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = async () => {
    try {
      setLoading(true);
      setError(null);

      const { data, error: rpcError } = await supabase
        .rpc('get_ocr_cost_summary')
        .maybeSingle();

      if (rpcError) throw rpcError;

      setSummary(data || {
        documents_used: 0,
        free_remaining: 1000,
        cost_usd: 0,
        usage_pct: 0,
        status: 'OK',
        alerts_active: 0
      });
    } catch (err: any) {
      console.error("Error loading OCR cost summary:", err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSummary();
  }, []);

  return {
    loading,
    summary,
    error,
    refresh: loadSummary
  };
}
