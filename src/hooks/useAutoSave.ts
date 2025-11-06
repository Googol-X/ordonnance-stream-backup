import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";

interface UseAutoSaveProps {
  docId: string;
  tests: any[];
  urgencyOverride: any;
  consignesOverride: any;
  enabled: boolean;
}

export function useAutoSave({
  docId,
  tests,
  urgencyOverride,
  consignesOverride,
  enabled,
}: UseAutoSaveProps) {
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (!enabled) return;

    // Clear previous timeout
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    // Set new timeout for auto-save
    timeoutRef.current = setTimeout(async () => {
      try {
        await supabase.from("review_drafts").upsert(
          {
            doc_id: docId,
            tests_json: tests,
            urgency_override: urgencyOverride,
            consignes_override: consignesOverride,
            updated_at_utc: new Date().toISOString(),
          },
          { onConflict: "doc_id" }
        );
      } catch (err) {
        console.error("Auto-save error:", err);
      }
    }, 10000); // 10 seconds

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [docId, tests, urgencyOverride, consignesOverride, enabled]);
}
