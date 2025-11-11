import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface UserDocument {
  doc_id: string;
  status: string;
  confidence_global: number | null;
  created_at_utc: string;
  storage_uri: string;
  urgence_niveau?: string;
  nb_tests?: number;
}

export interface UserStats {
  totalDocuments: number;
  successfulDocuments: number;
  avgConfidence: number;
  u1Count: number;
  u2Count: number;
  u3Count: number;
  u0Count: number;
}

export interface ConfidenceDataPoint {
  date: string;
  confidence: number;
  docId: string;
}

export function useUserProfile() {
  const { data: user } = useQuery({
    queryKey: ["current-user"],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");
      return user;
    },
  });

  const { data: profile, isLoading: profileLoading } = useQuery({
    queryKey: ["profile", user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();

      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  const { data: documents = [], isLoading: documentsLoading } = useQuery({
    queryKey: ["user-documents", user?.id],
    queryFn: async () => {
      if (!user?.id) return [];

      // Get documents via document_access
      const { data: accessData, error: accessError } = await supabase
        .from("document_access")
        .select("doc_id")
        .eq("user_id", user.id);

      if (accessError) throw accessError;

      const docIds = accessData.map(a => a.doc_id);
      if (docIds.length === 0) return [];

      // Get ingestion details for these documents
      const { data: ingestions, error: ingestionError } = await supabase
        .from("ingestions")
        .select("doc_id, status, confidence_global, created_at_utc, storage_uri")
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
      const docsWithDetails: UserDocument[] = ingestions.map(ing => {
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
    enabled: !!user?.id,
  });

  const stats: UserStats = {
    totalDocuments: documents.length,
    successfulDocuments: documents.filter(d => d.status === "SUCCESS").length,
    avgConfidence: documents.length > 0 
      ? documents.reduce((acc, d) => acc + (d.confidence_global || 0), 0) / documents.length
      : 0,
    u1Count: documents.filter(d => d.urgence_niveau === "U1").length,
    u2Count: documents.filter(d => d.urgence_niveau === "U2").length,
    u3Count: documents.filter(d => d.urgence_niveau === "U3").length,
    u0Count: documents.filter(d => d.urgence_niveau === "U0").length,
  };

  // Prepare confidence evolution data for chart
  const confidenceEvolution: ConfidenceDataPoint[] = documents
    .filter(d => d.confidence_global !== null)
    .map(d => ({
      date: new Date(d.created_at_utc).toISOString().split('T')[0],
      confidence: (d.confidence_global || 0) * 100,
      docId: d.doc_id,
    }))
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  return {
    user,
    profile,
    documents,
    stats,
    confidenceEvolution,
    isLoading: profileLoading || documentsLoading,
  };
}
