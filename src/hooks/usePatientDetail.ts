import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface PatientDocument {
  doc_id: string;
  status: string;
  confidence_global: number | null;
  created_at_utc: string;
  storage_uri: string;
  urgence_niveau?: string;
  nb_tests?: number;
  review_status?: string;
}

export interface PatientInfo {
  user_id: string;
  email: string | null;
  telephone: string | null;
  consentement_notification: boolean;
  canal_prefere: string | null;
  created_at: string;
  full_name?: string;
}

export interface PatientStats {
  totalDocuments: number;
  successfulDocuments: number;
  avgConfidence: number;
  u1Count: number;
  u2Count: number;
  u3Count: number;
  u0Count: number;
  pendingReview: number;
}

export function usePatientDetail(userId: string) {
  const { data: patientInfo, isLoading: patientLoading } = useQuery({
    queryKey: ["patient-info", userId],
    queryFn: async () => {
      // Get user profile
      const { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .maybeSingle();

      if (profileError) throw profileError;
      if (!profileData) return null;

      // Get patient info from patients table via email
      let patientData = null;
      if (profileData.email) {
        const { data } = await supabase
          .from("patients")
          .select("*")
          .eq("email", profileData.email)
          .maybeSingle();
        
        patientData = data;
      }

      return {
        user_id: profileData.id,
        email: profileData.email,
        full_name: profileData.full_name,
        created_at: profileData.created_at,
        telephone: patientData?.telephone || null,
        consentement_notification: patientData?.consentement_notification || false,
        canal_prefere: patientData?.canal_prefere || null,
      } as PatientInfo;
    },
    enabled: !!userId,
  });

  const { data: documents = [], isLoading: documentsLoading } = useQuery({
    queryKey: ["patient-documents", userId],
    queryFn: async () => {
      // Get documents via document_access
      const { data: accessData, error: accessError } = await supabase
        .from("document_access")
        .select("doc_id")
        .eq("user_id", userId);

      if (accessError) throw accessError;

      const docIds = accessData.map(a => a.doc_id);
      if (docIds.length === 0) return [];

      // Get ingestion details for these documents
      const { data: ingestions, error: ingestionError } = await supabase
        .from("ingestions")
        .select("doc_id, status, confidence_global, created_at_utc, storage_uri, review_status")
        .in("doc_id", docIds)
        .order("created_at_utc", { ascending: false });

      if (ingestionError) throw ingestionError;

      // Get rules outputs for urgence and tests count
      const { data: rulesData } = await supabase
        .from("rules_outputs")
        .select("doc_id, urgence_json")
        .in("doc_id", docIds);

      const { data: parsedData } = await supabase
        .from("parsed_tests")
        .select("doc_id, stats_json")
        .in("doc_id", docIds);

      // Merge data
      const docsWithDetails: PatientDocument[] = ingestions.map(ing => {
        const rules = rulesData?.find(r => r.doc_id === ing.doc_id);
        const parsed = parsedData?.find(p => p.doc_id === ing.doc_id);
        
        const urgenceJson = rules?.urgence_json as { niveau?: string } | null;
        const statsJson = parsed?.stats_json as { nb_tests_valides?: number } | null;
        
        return {
          ...ing,
          urgence_niveau: urgenceJson?.niveau,
          nb_tests: statsJson?.nb_tests_valides || 0,
        };
      });

      return docsWithDetails;
    },
    enabled: !!userId,
  });

  const stats: PatientStats = {
    totalDocuments: documents.length,
    successfulDocuments: documents.filter(d => d.status === "SUCCESS").length,
    avgConfidence: documents.length > 0 
      ? documents.reduce((acc, d) => acc + (d.confidence_global || 0), 0) / documents.length
      : 0,
    u1Count: documents.filter(d => d.urgence_niveau === "U1").length,
    u2Count: documents.filter(d => d.urgence_niveau === "U2").length,
    u3Count: documents.filter(d => d.urgence_niveau === "U3").length,
    u0Count: documents.filter(d => d.urgence_niveau === "U0").length,
    pendingReview: documents.filter(d => d.review_status === "PENDING").length,
  };

  return {
    patientInfo,
    documents,
    stats,
    isLoading: patientLoading || documentsLoading,
  };
}
