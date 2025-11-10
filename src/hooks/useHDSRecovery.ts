import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface RecoveryDiagnostic {
  id: string;
  triggered_at: string;
  previous_score: number;
  causes_identified: any;
  corrective_actions: any;
  status: string;
  restored_score: number | null;
  recovery_duration_minutes: number | null;
  snapshot_id: string;
  report_path: string | null;
  completed_at_utc: string | null;
}

interface RecoverySnapshot {
  id: string;
  snapshot_timestamp: string;
  snapshot_path: string;
  checksum_sha256: string;
  tables_included: string[];
  metadata_json: any;
}

export function useHDSRecovery() {
  const [loading, setLoading] = useState(false);
  const [diagnostics, setDiagnostics] = useState<RecoveryDiagnostic[]>([]);
  const [snapshots, setSnapshots] = useState<RecoverySnapshot[]>([]);
  const [activeRecovery, setActiveRecovery] = useState<RecoveryDiagnostic | null>(null);
  const [safeMode, setSafeMode] = useState(false);

  const fetchRecoveryData = async () => {
    try {
      setLoading(true);

      // Fetch diagnostics
      const { data: diagData, error: diagError } = await supabase
        .from('hds_recovery_diagnostics')
        .select('*')
        .order('triggered_at', { ascending: false })
        .limit(10);

      if (diagError) throw diagError;
      setDiagnostics(diagData || []);

      // Find active recovery
      const active = diagData?.find(d => d.status === 'IN_PROGRESS' || d.status === 'MANUAL_INTERVENTION_REQUIRED');
      setActiveRecovery(active || null);

      // Fetch snapshots
      const { data: snapData, error: snapError } = await supabase
        .from('recovery_integrity_checksums')
        .select('*')
        .order('snapshot_timestamp', { ascending: false })
        .limit(10);

      if (snapError) throw snapError;
      setSnapshots(snapData || []);

      // Check safe mode status
      const { data: configData } = await supabase
        .from('system_config')
        .select('config_value')
        .eq('config_key', 'HDS_PRODUCTION_SAFE_MODE')
        .single();

      setSafeMode(configData?.config_value === 'true');

    } catch (err: any) {
      console.error("Error fetching recovery data:", err);
      toast.error(`Erreur: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const triggerManualRecovery = async () => {
    try {
      setLoading(true);
      toast.info("🚨 Déclenchement manuel du mode recovery...");

      // Get current HDS score
      const { data: latestReport } = await supabase
        .from('hds_monitoring_reports')
        .select('score')
        .order('created_at', { ascending: false })
        .limit(1)
        .single();

      const currentScore = latestReport?.score || 0;

      const { data, error } = await supabase.functions.invoke('hds-auto-recovery', {
        body: { currentScore }
      });

      if (error) throw error;

      if (data.success) {
        toast.success(`✅ Recovery ${data.status === 'COMPLETED' ? 'terminé' : 'en cours'}`);
      } else {
        toast.error("❌ Échec du recovery");
      }

      await fetchRecoveryData();
      return data;

    } catch (err: any) {
      console.error("Error triggering recovery:", err);
      toast.error(`Erreur: ${err.message}`);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const deactivateSafeMode = async () => {
    try {
      setLoading(true);
      toast.info("🔓 Désactivation du mode sécurisé...");

      const { error } = await supabase
        .from('system_config')
        .upsert({
          config_key: 'HDS_PRODUCTION_SAFE_MODE',
          config_value: 'false',
          updated_at: new Date().toISOString()
        }, { onConflict: 'config_key' });

      if (error) throw error;

      toast.success("✅ Mode sécurisé désactivé");
      await fetchRecoveryData();

    } catch (err: any) {
      console.error("Error deactivating safe mode:", err);
      toast.error(`Erreur: ${err.message}`);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecoveryData();

    // Subscribe to real-time updates
    const channel = supabase
      .channel('hds-recovery-updates')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'hds_recovery_diagnostics'
        },
        () => {
          fetchRecoveryData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  return {
    loading,
    diagnostics,
    snapshots,
    activeRecovery,
    safeMode,
    fetchRecoveryData,
    triggerManualRecovery,
    deactivateSafeMode
  };
}
