import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface AutoCorrectionStep {
  success: boolean;
  step: string;
  status: 'running' | 'completed' | 'failed';
  message: string;
  details?: any;
  timestamp: string;
}

interface AutoCorrectionResult {
  success: boolean;
  message: string;
  summary?: {
    environment: string;
    hds_score: number;
    e2e_pass_rate: number;
    duration_ms: number;
    certified_at: string;
  };
  steps?: AutoCorrectionStep[];
  error?: string;
}

export function useHDSAutoCorrection() {
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentStep, setCurrentStep] = useState<string>('');
  const [steps, setSteps] = useState<AutoCorrectionStep[]>([]);
  const [result, setResult] = useState<AutoCorrectionResult | null>(null);

  const startAutoCorrection = async () => {
    try {
      setLoading(true);
      setProgress(0);
      setCurrentStep('Initializing...');
      setSteps([]);
      setResult(null);

      toast.info("🚀 Starting HDS auto-correction...");

      const { data: session } = await supabase.auth.getSession();
      if (!session.session) {
        throw new Error("Not authenticated");
      }

      setProgress(10);
      setCurrentStep('Running preflight checks...');

      const { data, error } = await supabase.functions.invoke('hds-auto-correction', {
        headers: {
          Authorization: `Bearer ${session.session.access_token}`
        }
      });

      if (error) {
        throw error;
      }

      if (data.steps) {
        setSteps(data.steps);
        
        // Update progress based on completed steps
        const totalSteps = 5; // preflight, e2e, report, switch, archive
        const completedSteps = data.steps.filter((s: AutoCorrectionStep) => s.status === 'completed').length;
        setProgress(Math.round((completedSteps / totalSteps) * 100));
      }

      setResult(data);
      setProgress(100);
      setCurrentStep('Completed');

      if (data.success) {
        toast.success("🎉 Production HDS successfully activated!");
      } else {
        toast.error("Auto-correction failed - check logs");
      }

      return data;

    } catch (err: any) {
      console.error("Auto-correction error:", err);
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

  const rollback = async (reason: string) => {
    try {
      setLoading(true);
      toast.warning("🚨 Initiating emergency rollback...");

      const { data: session } = await supabase.auth.getSession();
      if (!session.session) {
        throw new Error("Not authenticated");
      }

      const { data, error } = await supabase.functions.invoke('hds-emergency-rollback', {
        body: { reason },
        headers: {
          Authorization: `Bearer ${session.session.access_token}`
        }
      });

      if (error) {
        throw error;
      }

      toast.success("✅ Emergency rollback completed");
      return data;

    } catch (err: any) {
      console.error("Rollback error:", err);
      toast.error(`Rollback failed: ${err.message}`);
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
    startAutoCorrection,
    rollback
  };
}
