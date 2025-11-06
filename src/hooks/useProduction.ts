import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

export function useProduction() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState<any[]>([]);
  const [circuitBreakers, setCircuitBreakers] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [environment, setEnvironment] = useState<string>('PREPROD');

  const loadConfig = async () => {
    try {
      const { data, error } = await supabase
        .from("system_config")
        .select("*")
        .order("config_key");

      if (error) throw error;

      setConfig(data || []);
      
      const envConfig = data?.find(c => c.config_key === 'ENVIRONMENT');
      if (envConfig) {
        setEnvironment(envConfig.config_value);
      }
    } catch (err: any) {
      console.error("Error loading config:", err);
      throw err;
    }
  };

  const loadCircuitBreakers = async () => {
    try {
      const { data, error } = await supabase
        .from("circuit_breaker_state")
        .select("*")
        .order("breaker_name");

      if (error) throw error;
      setCircuitBreakers(data || []);
    } catch (err: any) {
      console.error("Error loading circuit breakers:", err);
      throw err;
    }
  };

  const loadAlerts = async () => {
    try {
      const { data, error } = await supabase
        .from("production_alerts")
        .select("*")
        .eq("status", "ACTIVE")
        .order("created_at_utc", { ascending: false })
        .limit(20);

      if (error) throw error;
      setAlerts(data || []);
    } catch (err: any) {
      console.error("Error loading alerts:", err);
      throw err;
    }
  };

  const loadAll = async () => {
    try {
      setLoading(true);
      setError(null);
      await Promise.all([loadConfig(), loadCircuitBreakers(), loadAlerts()]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const checkSecrets = async (targetEnv: string = 'PRODUCTION') => {
    try {
      const { data, error } = await supabase.functions.invoke("check-prod-secrets", {
        body: { target_environment: targetEnv }
      });
      if (error) throw error;
      return data;
    } catch (err: any) {
      console.error("Error checking secrets:", err);
      throw err;
    }
  };

  const monitorCircuitBreakers = async () => {
    try {
      const { data, error } = await supabase.functions.invoke("circuit-breaker-monitor");
      if (error) throw error;
      await loadCircuitBreakers();
      await loadAlerts();
      return data;
    } catch (err: any) {
      console.error("Error monitoring circuit breakers:", err);
      throw err;
    }
  };

  const switchEnvironment = async (targetEnv: string, force: boolean = false) => {
    try {
      const { data, error } = await supabase.functions.invoke("switch-environment", {
        body: { target_environment: targetEnv, force }
      });
      if (error) throw error;
      await loadAll();
      return data;
    } catch (err: any) {
      console.error("Error switching environment:", err);
      throw err;
    }
  };

  const acknowledgeAlert = async (alertId: string) => {
    try {
      const { error } = await supabase
        .from("production_alerts")
        .update({
          status: 'ACKNOWLEDGED',
          acknowledged_at: new Date().toISOString()
        })
        .eq('alert_id', alertId);

      if (error) throw error;
      await loadAlerts();
    } catch (err: any) {
      console.error("Error acknowledging alert:", err);
      throw err;
    }
  };

  const resetCircuitBreaker = async (breakerName: string) => {
    try {
      const { error } = await supabase
        .from("circuit_breaker_state")
        .update({
          status: 'CLOSED',
          failure_count: 0,
          last_success_at: new Date().toISOString()
        })
        .eq('breaker_name', breakerName);

      if (error) throw error;
      await loadCircuitBreakers();
    } catch (err: any) {
      console.error("Error resetting circuit breaker:", err);
      throw err;
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  return {
    loading,
    error,
    config,
    circuitBreakers,
    alerts,
    environment,
    refreshData: loadAll,
    checkSecrets,
    monitorCircuitBreakers,
    switchEnvironment,
    acknowledgeAlert,
    resetCircuitBreaker,
  };
}
