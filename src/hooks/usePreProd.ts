import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export function usePreProd() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<any>(null);

  const runValidation = async () => {
    try {
      setLoading(true);
      setError(null);
      setResults(null);

      console.log("Starting pre-production validation...");

      // Run all validations in sequence
      const validationResults: any = {
        preflight: null,
        quality: null,
        rgpd: null,
        notifications: null,
        summary: null
      };

      // 1. Preflight check
      console.log("Running preflight check...");
      const { data: preflightData, error: preflightError } = await supabase.functions.invoke(
        "pipeline-preflight-check"
      );
      if (preflightError) throw preflightError;
      validationResults.preflight = preflightData;

      // 2. Quality suite
      console.log("Running quality suite...");
      const { data: qualityData, error: qualityError } = await supabase.functions.invoke(
        "run-preprod-quality-suite"
      );
      if (qualityError) throw qualityError;
      validationResults.quality = qualityData;

      // 3. RGPD compliance
      console.log("Validating RGPD compliance...");
      const { data: rgpdData, error: rgpdError } = await supabase.functions.invoke(
        "validate-rgpd-compliance"
      );
      if (rgpdError) throw rgpdError;
      validationResults.rgpd = rgpdData;

      // 4. Notification validation
      console.log("Validating notifications...");
      const { data: notifData, error: notifError } = await supabase.functions.invoke(
        "notif-preprod-validation"
      );
      if (notifError) throw notifError;
      validationResults.notifications = notifData;

      // 5. Generate summary
      console.log("Generating summary...");
      const { data: summaryData, error: summaryError } = await supabase.functions.invoke(
        "generate-preprod-summary"
      );
      if (summaryError) throw summaryError;
      validationResults.summary = summaryData;

      setResults(validationResults);
      return validationResults;
    } catch (err: any) {
      console.error("Error running validation:", err);
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const fetchReports = async () => {
    try {
      const { data, error } = await supabase
        .from("preprod_reports")
        .select("*")
        .order("created_at_utc", { ascending: false })
        .limit(20);

      if (error) throw error;
      return data;
    } catch (err: any) {
      console.error("Error fetching reports:", err);
      throw err;
    }
  };

  const fetchTestRuns = async () => {
    try {
      const { data, error } = await supabase
        .from("preprod_runs")
        .select("*")
        .order("created_at_utc", { ascending: false })
        .limit(50);

      if (error) throw error;
      return data;
    } catch (err: any) {
      console.error("Error fetching test runs:", err);
      throw err;
    }
  };

  return {
    loading,
    error,
    results,
    runValidation,
    fetchReports,
    fetchTestRuns,
  };
}
