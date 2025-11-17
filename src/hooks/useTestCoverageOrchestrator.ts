import { useState, useEffect } from 'react';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

export function useTestCoverageOrchestrator() {
  const [pollingRunId, setPollingRunId] = useState<string | null>(null);
  const queryClient = useQueryClient();

  // Orchestration mutations
  const startTest = useMutation({
    mutationFn: async (numPrescriptions: number = 50) => {
      const { data, error } = await supabase.functions.invoke('orchestrate-test-coverage', {
        body: { action: 'start', num_prescriptions: numPrescriptions }
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      setPollingRunId(data.run_id);
      toast.success('Test démarré');
    },
    onError: (error: Error) => {
      toast.error(`Erreur: ${error.message}`);
    }
  });

  const continueTest = useMutation({
    mutationFn: async ({ runId, numPrescriptions }: { runId: string; numPrescriptions: number }) => {
      const { data, error } = await supabase.functions.invoke('orchestrate-test-coverage', {
        body: { action: 'continue', run_id: runId, num_prescriptions: numPrescriptions }
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      setPollingRunId(data.run_id);
      toast.success('Test continué');
    },
    onError: (error: Error) => {
      toast.error(`Erreur: ${error.message}`);
    }
  });

  const cancelTest = useMutation({
    mutationFn: async (runId: string) => {
      const { data, error } = await supabase.functions.invoke('orchestrate-test-coverage', {
        body: { action: 'cancel', run_id: runId }
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      setPollingRunId(null);
      toast.success('Test annulé');
      queryClient.invalidateQueries({ queryKey: ['test-coverage-runs'] });
    },
    onError: (error: Error) => {
      toast.error(`Erreur: ${error.message}`);
    }
  });

  // Polling pour suivre la progression
  useEffect(() => {
    if (!pollingRunId) return;

    const interval = setInterval(async () => {
      const { data } = await supabase
        .from('test_coverage_runs')
        .select('status, metadata_json, total_prescriptions')
        .eq('run_id', pollingRunId)
        .single();

      if (data) {
        queryClient.setQueryData(['test-coverage-runs'], (old: any) => {
          if (!old) return old;
          return old.map((run: any) => 
            run.run_id === pollingRunId ? { ...run, ...data } : run
          );
        });

        // Arrêter le polling si terminé ou erreur
        if (['ANALYZED', 'ERROR', 'CANCELLED'].includes(data.status)) {
          setPollingRunId(null);
          queryClient.invalidateQueries({ queryKey: ['test-coverage-runs'] });
          
          if (data.status === 'ANALYZED') {
            toast.success('✓ Analyse terminée');
          } else if (data.status === 'ERROR') {
            toast.error('✗ Erreur lors du traitement');
          }
        }
      }
    }, 2000); // Poll toutes les 2s

    return () => clearInterval(interval);
  }, [pollingRunId, queryClient]);

  return {
    startTest,
    continueTest,
    cancelTest,
    isRunning: pollingRunId !== null,
    currentRunId: pollingRunId
  };
}
