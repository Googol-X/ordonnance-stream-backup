import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface PIIDailyMetrics {
  date: string;
  total_redactions: number;
  pii_leaks_detected: number;
  tests_run: number;
  pass_rate: number;
}

export interface PIIAlert {
  id: string;
  timestamp: string;
  severity: 'critical' | 'warning' | 'info';
  message: string;
  doc_id?: string;
  details?: any;
}

export interface PIIScan {
  id: string;
  scan_date: string;
  status: string;
  pii_checks_passed: number;
  pii_checks_failed: number;
  total_checks: number;
  issues: any[];
}

export function usePIIMonitoring() {
  const [dailyMetrics, setDailyMetrics] = useState<PIIDailyMetrics[]>([]);
  const [alerts, setAlerts] = useState<PIIAlert[]>([]);
  const [scans, setScans] = useState<PIIScan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDailyMetrics = async () => {
    try {
      // Fetch E2E test reports with PII tests
      const { data: validationLogs, error: validationError } = await supabase
        .from('validation_logs')
        .select('*')
        .eq('validation_type', 'e2e_tests')
        .order('created_at_utc', { ascending: false })
        .limit(30);

      if (validationError) throw validationError;

      // Aggregate metrics by day
      const metricsMap = new Map<string, PIIDailyMetrics>();
      
      validationLogs?.forEach((log: any) => {
        const date = new Date(log.created_at_utc).toISOString().split('T')[0];
        const report = log.validation_report;
        
        if (!metricsMap.has(date)) {
          metricsMap.set(date, {
            date,
            total_redactions: 0,
            pii_leaks_detected: 0,
            tests_run: 0,
            pass_rate: 0,
          });
        }

        const metrics = metricsMap.get(date)!;
        
        // Count redactions from cases if available
        if (report.cases) {
          const casesWithLeaks = report.cases.filter((c: any) => !c.checks?.no_pii_leak);
          metrics.pii_leaks_detected += casesWithLeaks.length;
          metrics.tests_run += report.cases.length;
        }

        // Calculate pass rate
        if (report.policy_checks?.no_pii_in_logs === false) {
          metrics.pii_leaks_detected += 1;
        }

        if (report.metrics?.pass_rate) {
          const passRate = parseFloat(report.metrics.pass_rate.replace('%', ''));
          metrics.pass_rate = passRate;
        }
      });

      setDailyMetrics(Array.from(metricsMap.values()).reverse());
    } catch (err: any) {
      console.error('Error fetching daily metrics:', err);
      throw err;
    }
  };

  const fetchAlerts = async () => {
    try {
      // Fetch recent validation logs with PII issues
      const { data: validationLogs, error: validationError } = await supabase
        .from('validation_logs')
        .select('*')
        .eq('validation_type', 'e2e_tests')
        .order('created_at_utc', { ascending: false })
        .limit(10);

      if (validationError) throw validationError;

      const alertsList: PIIAlert[] = [];

      validationLogs?.forEach((log: any) => {
        const report = log.validation_report;
        
        // Check for PII leaks
        if (report.policy_checks?.no_pii_in_logs === false) {
          alertsList.push({
            id: log.validation_id,
            timestamp: log.created_at_utc,
            severity: 'critical',
            message: 'PII détecté dans les logs du système',
            details: report,
          });
        }

        // Check for test failures
        if (report.cases) {
          report.cases.forEach((testCase: any) => {
            if (testCase.checks?.no_pii_leak === false) {
              alertsList.push({
                id: `${log.validation_id}-${testCase.doc_id}`,
                timestamp: log.created_at_utc,
                severity: 'warning',
                message: `Fuite PII détectée pour ${testCase.doc_id}`,
                doc_id: testCase.doc_id,
                details: testCase,
              });
            }
          });
        }
      });

      setAlerts(alertsList);
    } catch (err: any) {
      console.error('Error fetching alerts:', err);
      throw err;
    }
  };

  const fetchScans = async () => {
    try {
      // Fetch GDPR reports
      const { data: gdprReports, error: gdprError } = await supabase
        .from('gdpr_reports')
        .select('*')
        .order('created_at_utc', { ascending: false })
        .limit(20);

      if (gdprError) throw gdprError;

      const scansList: PIIScan[] = gdprReports?.map((report: any) => {
        const piiIssues = report.issues.filter((issue: any) => 
          issue.code?.includes('PII') || issue.message?.toLowerCase().includes('pii')
        );

        return {
          id: report.id,
          scan_date: report.report_date,
          status: report.status,
          pii_checks_passed: report.stats.passed - piiIssues.length,
          pii_checks_failed: piiIssues.length,
          total_checks: report.stats.total_checks,
          issues: piiIssues,
        };
      }) || [];

      setScans(scansList);
    } catch (err: any) {
      console.error('Error fetching scans:', err);
      throw err;
    }
  };

  const refreshData = async () => {
    setLoading(true);
    setError(null);
    try {
      await Promise.all([
        fetchDailyMetrics(),
        fetchAlerts(),
        fetchScans(),
      ]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshData();
  }, []);

  return {
    dailyMetrics,
    alerts,
    scans,
    loading,
    error,
    refreshData,
  };
}
