import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface E2ETestCase {
  doc_id: string;
  source: 'camera' | 'manual_upload' | 'email_inbox' | 'whatsapp_mms';
  status: 'DONE' | 'REVIEW' | 'FAILED';
  latency_ms: number;
  confidence?: number;
  urgence?: string;
  consignes_count: number;
  notify_status: 'SKIPPED' | 'DRY_RUN' | 'SENT' | 'N/A';
  errors: string[];
  checks: {
    latency_ok: boolean;
    confidence_ok: boolean;
    message_ok: boolean;
    consignes_ok: boolean;
    no_pii_leak: boolean;
  };
}

export interface E2EReport {
  run_id: string;
  started_at: string;
  finished_at: string;
  cases: E2ETestCase[];
  metrics: {
    latency_p95_ms: number;
    avg_confidence: number;
    pass_rate: string;
  };
  policy_checks: {
    no_pii_in_logs: boolean;
    dry_run_respected: boolean;
  };
  status: 'PASS' | 'WARN' | 'FAIL';
  preflight?: {
    environment_ok: boolean;
    rls_ok: boolean;
    storage_ok: boolean;
  };
  ocr_config?: {
    provider: string;
    lang_hint: string;
    mock_enabled: boolean;
    gcp_project_id?: string;
    gcp_project_number?: string;
  };
}

export function useE2ETests() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<E2EReport | null>(null);

  const runTests = async (piiTest: boolean = false) => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('run-e2e-tests', {
        body: { pii_test: piiTest }
      });
      if (invokeError) throw invokeError;
      setReport(data as E2EReport);
      return data;
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const fetchHistory = async (limit = 10) => {
    const { data, error } = await supabase
      .from('preprod_reports')
      .select('*')
      .eq('report_type', 'e2e_4channels')
      .order('created_at_utc', { ascending: false })
      .limit(limit);

    if (error) throw error;
    return data;
  };

  return { loading, error, report, runTests, fetchHistory };
}
