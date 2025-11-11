import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

interface CheckItem {
  id: string;
  label: string;
  status: 'pass' | 'fail' | 'warning' | 'checking';
  required: boolean;
  message?: string;
  value?: string | number;
  threshold?: string | number;
}

export function usePreFlightChecks() {
  const [checks, setChecks] = useState<CheckItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [canGoLive, setCanGoLive] = useState(false);

  const runChecks = async () => {
    setLoading(true);
    const newChecks: CheckItem[] = [];

    try {
      // 1. Check HDS Score
      const { data: hdsReports } = await supabase
        .from('hds_audit_manual_runs')
        .select('score, status')
        .order('executed_at', { ascending: false })
        .limit(1);

      const hdsScore = hdsReports?.[0]?.score || 0;
      newChecks.push({
        id: 'hds_score',
        label: 'HDS Compliance Score',
        status: hdsScore >= 90 ? 'pass' : 'fail',
        required: true,
        message: hdsScore >= 90 ? 'Score meets minimum requirement' : 'Score below minimum threshold',
        value: hdsScore,
        threshold: 90
      });

      // 2. Check E2E Tests
      const { data: e2eReports } = await supabase
        .from('preprod_reports')
        .select('score, status')
        .eq('report_type', 'e2e_4channels')
        .order('created_at_utc', { ascending: false })
        .limit(1);

      const e2eScore = e2eReports?.[0]?.score || 0;
      newChecks.push({
        id: 'e2e_tests',
        label: 'E2E Test Pass Rate',
        status: e2eScore >= 95 ? 'pass' : 'fail',
        required: true,
        message: e2eScore >= 95 ? 'All critical tests passing' : 'Tests failing or not run',
        value: `${e2eScore}%`,
        threshold: '95%'
      });

      // 3. Check Critical Alerts
      const { data: alerts } = await supabase
        .from('production_alerts')
        .select('id, alert_type')
        .eq('status', 'ACTIVE')
        .eq('severity', 'CRITICAL')
        .neq('alert_type', 'AUTO_CORRECTION_FAILED');

      const criticalCount = alerts?.length || 0;
      newChecks.push({
        id: 'critical_alerts',
        label: 'Critical Alerts',
        status: criticalCount === 0 ? 'pass' : 'fail',
        required: true,
        message: criticalCount === 0 ? 'No active critical alerts' : `${criticalCount} critical alert(s) must be resolved`,
        value: criticalCount,
        threshold: 0
      });

      // 4. Check Environment
      const { data: envConfig } = await supabase
        .from('system_config')
        .select('config_value')
        .eq('config_key', 'ENVIRONMENT')
        .single();

      newChecks.push({
        id: 'environment',
        label: 'Environment Configuration',
        status: envConfig?.config_value === 'PREPROD' ? 'pass' : 'fail',
        required: true,
        message: envConfig?.config_value === 'PREPROD' ? 'Ready for production switch' : 'Must be in PREPROD before go-live',
        value: envConfig?.config_value || 'UNKNOWN'
      });

      // 5. Check Cron Jobs
      const { data: cronJobs } = await supabase
        .from('cron_jobs_view')
        .select('jobname, active');

      const criticalJobs = ['audit-logs-cleanup', 'insert-audit-report', 'hds-quarterly-report'];
      const activeJobs = cronJobs?.filter(j => criticalJobs.includes(j.jobname) && j.active) || [];
      
      newChecks.push({
        id: 'cron_jobs',
        label: 'Scheduled Jobs Active',
        status: activeJobs.length === criticalJobs.length ? 'pass' : 'warning',
        required: false,
        message: activeJobs.length === criticalJobs.length ? 'All critical cron jobs active' : 'Some cron jobs not active',
        value: `${activeJobs.length}/${criticalJobs.length}`
      });

      // 6. Check Circuit Breaker
      const { data: breakers } = await supabase
        .from('circuit_breaker_state')
        .select('status')
        .eq('breaker_name', 'pipeline_orchestrator')
        .single();

      newChecks.push({
        id: 'circuit_breaker',
        label: 'Circuit Breaker Status',
        status: breakers?.status === 'CLOSED' ? 'pass' : 'warning',
        required: false,
        message: breakers?.status === 'CLOSED' ? 'System operational' : 'Circuit breaker is open',
        value: breakers?.status || 'UNKNOWN'
      });

      // 7. Check PII Sanitization
      const { data: piiConfig } = await supabase
        .from('system_config')
        .select('config_value')
        .eq('config_key', 'PII_SANITIZATION_ENABLED')
        .single();

      newChecks.push({
        id: 'pii_sanitization',
        label: 'PII Sanitization',
        status: piiConfig?.config_value === 'true' ? 'pass' : 'fail',
        required: true,
        message: piiConfig?.config_value === 'true' ? 'PII protection active' : 'PII sanitization not enabled',
        value: piiConfig?.config_value === 'true' ? 'Enabled' : 'Disabled'
      });

      // 8. Check Archiving
      const { data: archiveConfig } = await supabase
        .from('system_config')
        .select('config_value')
        .eq('config_key', 'HDS_ARCHIVE_ENABLED')
        .single();

      newChecks.push({
        id: 'archiving',
        label: 'HDS Archiving',
        status: archiveConfig?.config_value === 'true' ? 'pass' : 'warning',
        required: false,
        message: archiveConfig?.config_value === 'true' ? 'Archiving configured' : 'Archiving not enabled',
        value: archiveConfig?.config_value === 'true' ? 'Enabled' : 'Disabled'
      });

      setChecks(newChecks);
      
      // Determine if can go live
      const allRequiredPassed = newChecks
        .filter(c => c.required)
        .every(c => c.status === 'pass');
      
      setCanGoLive(allRequiredPassed);

    } catch (error) {
      console.error('Pre-flight check error:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runChecks();
  }, []);

  return {
    checks,
    loading,
    canGoLive,
    refresh: runChecks
  };
}
