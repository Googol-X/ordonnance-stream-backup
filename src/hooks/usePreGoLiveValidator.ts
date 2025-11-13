import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface PreGoLiveReport {
  timestamp: string;
  go_live_ready: boolean;
  config_status: string;
  missing_keys?: string[];
  ocr_status: string;
  ocr_confidence?: number;
  ocr_latency_ms?: number;
  ocr_error?: string;
  twilio_status: string;
  twilio_latency_ms?: number;
  twilio_error?: string;
  twilio_reason?: string;
  hds_status: string;
  hds_score?: number;
  hds_error?: string;
  hds_details?: any;
  critical_alerts_count?: number;
  alerts_status: string;
  ocr_usage?: {
    document_count: number;
    cost_usd: number;
  };
  monitoring_status: string;
  rollback_status: string;
  rollback_error?: string;
  summary: string;
  total_duration_ms: number;
}

export const usePreGoLiveValidator = () => {
  const { data: report, isLoading, error, refetch } = useQuery({
    queryKey: ["pre-go-live-validator"],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke<PreGoLiveReport>(
        "pre-go-live-validator"
      );
      
      if (error) throw error;
      return data;
    },
    refetchInterval: false,
    refetchOnWindowFocus: false,
  });

  return {
    report,
    isLoading,
    error,
    refetch,
  };
};
