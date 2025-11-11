import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface RestoreStep {
  step: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  message: string;
  details?: any;
  timestamp: string;
}

interface RestoreResult {
  success: boolean;
  message: string;
  summary?: {
    duration_ms: number;
    alerts_resolved: number;
    hds_score: number;
    steps_completed: number;
    total_steps: number;
  };
  steps?: RestoreStep[];
  next_steps?: string[];
  error?: string;
}

export function useHDSRestore() {
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentStep, setCurrentStep] = useState<string>('');
  const [steps, setSteps] = useState<RestoreStep[]>([]);
  const [result, setResult] = useState<RestoreResult | null>(null);

  const startRestore = async () => {
    try {
      setLoading(true);
      setProgress(0);
      setCurrentStep('Initializing restoration...');
      setSteps([]);
      setResult(null);

      toast.info("🔄 Starting HDS compliance restoration...");

      const { data: session } = await supabase.auth.getSession();
      if (!session.session) {
        throw new Error("Not authenticated");
      }

      setProgress(10);
      setCurrentStep('Checking system status...');

      const { data, error } = await supabase.functions.invoke('hds-restore-compliance', {
        headers: {
          Authorization: `Bearer ${session.session.access_token}`
        }
      });

      if (error) {
        throw error;
      }

      if (data.steps) {
        setSteps(data.steps);
        
        const completedSteps = data.steps.filter((s: RestoreStep) => s.status === 'completed').length;
        const totalSteps = data.steps.length;
        setProgress(Math.round((completedSteps / totalSteps) * 100));
      }

      setResult(data);
      setProgress(100);
      setCurrentStep('Restoration completed');

      if (data.success) {
        toast.success("✅ HDS compliance restored successfully!");
      } else {
        toast.error("❌ Restoration completed with warnings");
      }

      return data;

    } catch (err: any) {
      console.error("Restoration error:", err);
      toast.error(`Error: ${err.message}`);
      setResult({
        success: false,
        message: err.message,
        error: err.message
      });
      throw err;
    } finally {
      setLoading(false);
    }
  };

  return {
    loading,
    progress,
    currentStep,
    steps,
    result,
    startRestore
  };
}
