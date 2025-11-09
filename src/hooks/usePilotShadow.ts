import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

export interface PilotShadowRun {
  run_id: string;
  pilot_name: string;
  started_at: string;
  finished_at?: string;
  batch_size: number;
  frozen_dict_version?: string;
  frozen_rules_version?: string;
  frozen_sanitization_version?: string;
  docs_processing: Array<{
    doc_id: string;
    source: string;
    status: string;
    started_at?: string;
    finished_at?: string;
    error?: string;
  }>;
  current_step?: string;
  progress_pct: number;
  pass_rate?: number;
  latency_p95_ms?: number;
  latency_avg_ms?: number;
  avg_confidence?: number;
  consignes_count_avg?: number;
  no_pii_in_logs?: boolean;
  oracle_provided: boolean;
  oracle_accuracy_tests?: number;
  oracle_accuracy_consignes?: number;
  oracle_details?: any;
  channel_stats?: Record<string, any>;
  final_status?: string;
  go_no_go_criteria?: Array<{
    name: string;
    passed: boolean;
    actual_value: any;
    required_value: string;
  }>;
  failure_reasons?: string[];
  report_json?: any;
  report_pdf_url?: string;
}

export interface BatchDoc {
  doc_id: string;
  source: string;
  file?: File;
  file_url?: string;
}

export interface OracleData {
  doc_id: string;
  expected_tests: string[];
  expected_consignes: string[];
  expected_urgence?: string;
}

export function usePilotShadow() {
  const [loading, setLoading] = useState(false);
  const [currentRun, setCurrentRun] = useState<PilotShadowRun | null>(null);
  const [recentRuns, setRecentRuns] = useState<PilotShadowRun[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Load recent runs
  const loadRecentRuns = async () => {
    const { data, error } = await supabase
      .from('pilot_shadow_runs')
      .select('*')
      .order('started_at', { ascending: false })
      .limit(10);

    if (!error && data) {
      setRecentRuns(data as unknown as PilotShadowRun[]);
    }
  };

  // Start pilot shadow run
  const startPilot = async (
    batchDocs: BatchDoc[],
    oracleData?: OracleData[],
    pilotName?: string
  ) => {
    setLoading(true);
    setError(null);
    setCurrentRun(null);

    try {
      // Upload files to storage first if they exist
      const docsWithUrls = await Promise.all(
        batchDocs.map(async (doc) => {
          if (doc.file) {
            const filePath = `pilot-shadow/${Date.now()}-${doc.file.name}`;
            const { data: uploadData, error: uploadError } = await supabase.storage
              .from('ordonnances')
              .upload(filePath, doc.file);

            if (uploadError) throw uploadError;

            const { data: urlData } = supabase.storage
              .from('ordonnances')
              .getPublicUrl(filePath);

            return {
              doc_id: doc.doc_id,
              source: doc.source,
              file_url: urlData.publicUrl
            };
          }
          return {
            doc_id: doc.doc_id,
            source: doc.source,
            file_url: doc.file_url
          };
        })
      );

      console.log('[PILOT] Starting pilot with', docsWithUrls.length, 'docs');

      // Invoke run-pilot-shadow
      const { data, error: invokeError } = await supabase.functions.invoke(
        'run-pilot-shadow',
        {
          body: {
            batch_docs: docsWithUrls,
            oracle_data: oracleData,
            pilot_name: pilotName || `Pilot-${new Date().toISOString().split('T')[0]}`
          }
        }
      );

      if (invokeError) throw invokeError;

      console.log('[PILOT] Pilot started:', data);
      
      // Load the run from DB to get realtime updates
      if (data.run_id) {
        const { data: runData } = await supabase
          .from('pilot_shadow_runs')
          .select('*')
          .eq('run_id', data.run_id)
          .single();

        if (runData) {
          setCurrentRun(runData as unknown as PilotShadowRun);
        }
      }

      return data;
    } catch (err: any) {
      console.error('[PILOT] Error starting pilot:', err);
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // Subscribe to realtime updates for current run
  const subscribeToRun = (runId: string) => {
    console.log('[PILOT] Subscribing to run:', runId);

    const channel = supabase
      .channel(`pilot_run_${runId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'pilot_shadow_runs',
          filter: `run_id=eq.${runId}`
        },
        (payload) => {
          console.log('[PILOT] Realtime update:', payload);
          setCurrentRun(payload.new as unknown as PilotShadowRun);
        }
      )
      .subscribe();

    return () => {
      console.log('[PILOT] Unsubscribing from run:', runId);
      supabase.removeChannel(channel);
    };
  };

  // Load a specific run
  const loadRun = async (runId: string) => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('pilot_shadow_runs')
        .select('*')
        .eq('run_id', runId)
        .single();

      if (error) throw error;

      setCurrentRun(data as unknown as PilotShadowRun);
      return data;
    } catch (err: any) {
      console.error('[PILOT] Error loading run:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Export report
  const exportReport = (run: PilotShadowRun, format: 'json') => {
    if (format === 'json') {
      const blob = new Blob([JSON.stringify(run.report_json, null, 2)], {
        type: 'application/json'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pilot_report_${run.run_id}.json`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  useEffect(() => {
    loadRecentRuns();
  }, []);

  return {
    loading,
    currentRun,
    recentRuns,
    error,
    startPilot,
    subscribeToRun,
    loadRun,
    exportReport,
    loadRecentRuns
  };
}
