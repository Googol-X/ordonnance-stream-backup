import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface ValidationCriterion {
  key: string;
  label: string;
  required: number | string;
  actual: number | string;
  status: 'pass' | 'fail' | 'checking';
  severity: 'critical' | 'warning';
}

interface GoLiveResult {
  success: boolean;
  status: 'CERTIFIED' | 'BLOCKED';
  message: string;
  metrics?: any;
  failures?: any[];
  certification?: any;
}

export function useHDSGoLive() {
  const [loading, setLoading] = useState(false);
  const [validating, setValidating] = useState(false);
  const [resolvingBlockers, setResolvingBlockers] = useState(false);
  const [validationStatus, setValidationStatus] = useState<'idle' | 'validating' | 'passed' | 'failed'>('idle');
  const [criteria, setCriteria] = useState<ValidationCriterion[]>([
    { key: 'hds_health_score', label: 'Score HDS', required: 90, actual: '...', status: 'checking', severity: 'critical' },
    { key: 'pii_sanitization_rate', label: 'PII Sanitization', required: 99, actual: '...', status: 'checking', severity: 'critical' },
    { key: 'cron_success_rate', label: 'Cron Success Rate', required: 95, actual: '...', status: 'checking', severity: 'critical' },
    { key: 'alerts_critical_active', label: 'Critical Alerts', required: 0, actual: '...', status: 'checking', severity: 'critical' },
    { key: 'archive_status', label: 'Archive Status', required: 'active', actual: '...', status: 'checking', severity: 'critical' },
    { key: 'e2e_pass_rate', label: 'E2E Pass Rate', required: 95, actual: '...', status: 'checking', severity: 'critical' },
    { key: 'audit_errors_rate', label: 'Audit Error Rate', required: 5, actual: '...', status: 'checking', severity: 'warning' },
    { key: 'rls_enabled_tables', label: 'RLS Enabled Tables', required: 41, actual: '...', status: 'checking', severity: 'critical' }
  ]);
  const [result, setResult] = useState<GoLiveResult | null>(null);
  const [blockerResolution, setBlockerResolution] = useState<any>(null);

  const validateCriteria = async () => {
    try {
      setValidating(true);
      setValidationStatus('validating');

      const { data: session } = await supabase.auth.getSession();
      if (!session.session) {
        throw new Error("Not authenticated");
      }

      const { data, error } = await supabase.functions.invoke('hds-go-live-orchestrator', {
        body: { phase: 'validate_only' },
        headers: {
          Authorization: `Bearer ${session.session.access_token}`
        }
      });

      if (error) {
        throw error;
      }

      if (data.criteria) {
        setCriteria(data.criteria);
      }

      setValidationStatus(data.all_passed ? 'passed' : 'failed');
      
      if (data.all_passed) {
        toast.success("All validation criteria passed!");
      } else {
        toast.warning(`${data.failures.length} criteria failed`);
      }

      return data;

    } catch (err: any) {
      console.error("Validation error:", err);
      toast.error(`Validation failed: ${err.message}`);
      setValidationStatus('failed');
      throw err;
    } finally {
      setValidating(false);
    }
  };

  const launchGoLive = async (force: boolean = false) => {
    try {
      setLoading(true);
      setResult(null);

      toast.info("🚀 Launching Go Live HDS...");

      const { data: session } = await supabase.auth.getSession();
      if (!session.session) {
        throw new Error("Not authenticated");
      }

      const { data, error } = await supabase.functions.invoke('hds-go-live-orchestrator', {
        body: { phase: 'execute', force },
        headers: {
          Authorization: `Bearer ${session.session.access_token}`
        }
      });

      if (error) {
        throw error;
      }

      setResult(data);

      if (data.success) {
        toast.success(`🎉 ${data.message}`);
      } else {
        toast.error(`❌ ${data.message}`);
      }

      return data;

    } catch (err: any) {
      console.error("Go Live error:", err);
      toast.error(`Go Live failed: ${err.message}`);
      setResult({
        success: false,
        status: 'BLOCKED',
        message: err.message
      });
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const resolveBlockers = async () => {
    try {
      setResolvingBlockers(true);
      toast.info("🔧 Resolving HDS blockers...");

      const { data: session } = await supabase.auth.getSession();
      if (!session.session) {
        throw new Error("Not authenticated");
      }

      const { data, error } = await supabase.functions.invoke('hds-resolve-blockers', {
        headers: {
          Authorization: `Bearer ${session.session.access_token}`
        }
      });

      if (error) {
        throw error;
      }

      setBlockerResolution(data);

      if (data.success) {
        toast.success(`✅ Blockers resolved! Expected score increase: +${data.expected_score_increase}%`);
        // Re-validate after resolution
        await validateCriteria();
      } else {
        toast.error("Failed to resolve blockers");
      }

      return data;

    } catch (err: any) {
      console.error("Blocker resolution error:", err);
      toast.error(`Resolution failed: ${err.message}`);
      throw err;
    } finally {
      setResolvingBlockers(false);
    }
  };

  return {
    loading,
    validating,
    resolvingBlockers,
    validationStatus,
    criteria,
    result,
    blockerResolution,
    validateCriteria,
    resolveBlockers,
    launchGoLive
  };
}
