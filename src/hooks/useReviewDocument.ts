import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

export function useReviewDocument(docId: string) {
  const [ingestion, setIngestion] = useState<any>(null);
  const [parsedTests, setParsedTests] = useState<any>(null);
  const [rulesOutput, setRulesOutput] = useState<any>(null);
  const [draft, setDraft] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    if (!docId) return;

    try {
      setLoading(true);

      const [
        ingestionRes,
        parsedTestsRes,
        rulesOutputRes,
        draftRes,
        auditRes,
      ] = await Promise.all([
        supabase.from("ingestions").select("*").eq("doc_id", docId).single(),
        supabase.from("parsed_tests").select("*").eq("doc_id", docId).single(),
        supabase.from("rules_outputs").select("*").eq("doc_id", docId).single(),
        supabase
          .from("review_drafts")
          .select("*")
          .eq("doc_id", docId)
          .maybeSingle(),
        supabase
          .from("review_audit")
          .select("*")
          .eq("doc_id", docId)
          .order("timestamp_utc", { ascending: false }),
      ]);

      if (ingestionRes.error) throw ingestionRes.error;

      setIngestion(ingestionRes.data);
      setParsedTests(parsedTestsRes.data);
      setRulesOutput(rulesOutputRes.data);
      setDraft(draftRes.data);
      setAuditLogs(auditRes.data || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [docId]);

  return {
    ingestion,
    parsedTests,
    rulesOutput,
    draft,
    auditLogs,
    loading,
    error,
    refreshData: loadData,
  };
}
