import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

export interface E2ETestRun {
  run_id: string;
  started_at: string;
  finished_at: string;
  status: 'PASS' | 'WARN' | 'FAIL';
  cases: Array<{
    doc_id: string;
    source: string;
    status: string;
    latency_ms: number;
    confidence?: number;
    errors: string[];
  }>;
  metrics: {
    latency_p95_ms: number;
    avg_confidence: number;
    pass_rate: string;
  };
  preflight?: {
    environment_ok: boolean;
    rls_ok: boolean;
    storage_ok: boolean;
  };
}

export interface E2EMonitoringData {
  runs: E2ETestRun[];
  loading: boolean;
  latestRun?: E2ETestRun;
}

export function useE2EMonitoring() {
  const [data, setData] = useState<E2EMonitoringData>({
    runs: [],
    loading: true
  });

  const fetchRuns = async () => {
    try {
      const { data: validationLogs, error } = await supabase
        .from('validation_logs')
        .select('*')
        .or('validation_type.eq.e2e_x4,validation_type.eq.e2e_x4_preprod_v2,validation_type.eq.e2e_x4_fixed,validation_type.eq.e2e_tests')
        .order('created_at_utc', { ascending: false })
        .limit(50);

      if (error) throw error;

      const runs = (validationLogs || []).map((log: any) => ({
        ...(log.validation_report as E2ETestRun),
        created_at: log.created_at_utc
      }));

      setData({
        runs,
        loading: false,
        latestRun: runs[0]
      });
    } catch (error: any) {
      console.error('Error fetching E2E runs:', error);
      toast.error('Erreur de chargement des données');
      setData(prev => ({ ...prev, loading: false }));
    }
  };

  useEffect(() => {
    fetchRuns();

    // Subscribe to realtime updates
    const channel = supabase
      .channel('validation_logs_changes')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'validation_logs',
          filter: 'validation_type=in.(e2e_x4,e2e_x4_preprod_v2,e2e_x4_fixed,e2e_tests)'
        },
        (payload) => {
          console.log('New E2E test run:', payload);
          fetchRuns();
          toast.success('Nouveau test E2E détecté');
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  return { ...data, refresh: fetchRuns };
}
