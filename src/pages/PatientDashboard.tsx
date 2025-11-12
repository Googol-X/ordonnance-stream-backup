import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, Upload, FileText, Bell, Info } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import DocumentCard from "@/components/patient/DocumentCard";
import UploadZone from "@/components/patient/UploadZone";
import { useRealtimeIngestionStatus } from "@/hooks/useRealtimeIngestionStatus";

interface Document {
  doc_id: string;
  created_at_utc: string;
  status: string;
  confidence_global: number | null;
  urgence_niveau: string | null;
}

export default function PatientDashboard() {
  const [loading, setLoading] = useState(true);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [profile, setProfile] = useState<any>(null);

  // Listen to realtime updates for the most recent document
  const latestDocId = documents.length > 0 ? documents[0].doc_id : undefined;
  useRealtimeIngestionStatus(latestDocId);

  useEffect(() => {
    loadPatientData();
  }, []);

  const loadPatientData = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      // Load profile
      const { data: profileData } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();
      
      setProfile(profileData);

      // Load documents via document_access
      const { data: accessData } = await supabase
        .from("document_access")
        .select("doc_id")
        .eq("user_id", user.id);

      if (accessData && accessData.length > 0) {
        const docIds = accessData.map(d => d.doc_id);
        
        const { data: docsData } = await supabase
          .from("ingestions")
          .select(`
            doc_id,
            created_at_utc,
            status,
            confidence_global
          `)
          .in("doc_id", docIds)
          .order("created_at_utc", { ascending: false });

        // Get urgence info
        const { data: urgenceData } = await supabase
          .from("rules_outputs")
          .select("doc_id, urgence_json")
          .in("doc_id", docIds);

        const docsWithUrgence = docsData?.map(doc => {
          const urgenceInfo = urgenceData?.find(u => u.doc_id === doc.doc_id);
          const urgenceJson = urgenceInfo?.urgence_json as any;
          return {
            ...doc,
            urgence_niveau: urgenceJson?.niveau || null
          };
        }) || [];

        setDocuments(docsWithUrgence);
      }
    } catch (error) {
      console.error("Error loading patient data:", error);
    } finally {
      setLoading(false);
    }
  };

  // Realtime subscription for documents list updates
  useEffect(() => {
    const channel = supabase
      .channel('patient-documents')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'ingestions',
        },
        () => {
          // Reload data when any ingestion changes
          loadPatientData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const urgentDocs = documents.filter(d => d.urgence_niveau === "U1" || d.urgence_niveau === "U2");

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Welcome Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Bienvenue, {profile?.full_name || profile?.email}
          </CardTitle>
          <CardDescription>
            Gérez vos prescriptions et suivez leur analyse en temps réel
          </CardDescription>
        </CardHeader>
      </Card>

      {/* Urgent Alerts */}
      {urgentDocs.length > 0 && (
        <Alert className="border-destructive">
          <Bell className="h-4 w-4" />
          <AlertDescription>
            Vous avez <strong>{urgentDocs.length}</strong> prescription(s) nécessitant une attention urgente
          </AlertDescription>
        </Alert>
      )}

      {/* OCR Information Alert */}
      <Alert className="border-blue-500 bg-blue-50">
        <Info className="h-4 w-4 text-blue-600" />
        <AlertDescription className="text-blue-900">
          <strong>Analyse automatique :</strong> Vos prescriptions sont analysées par une intelligence artificielle médicale professionnelle (Google Vision API). 
          Les 1000 premiers documents par mois sont gratuits, puis environ 0.15 cts d'euro par document.
        </AlertDescription>
      </Alert>

      {/* Upload Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Upload className="h-5 w-5" />
            Nouvelle prescription
          </CardTitle>
          <CardDescription>
            Prenez une photo ou uploadez une prescription
          </CardDescription>
        </CardHeader>
        <CardContent>
          <UploadZone onUploadComplete={loadPatientData} />
        </CardContent>
      </Card>

      {/* Documents List */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Mes prescriptions
            <Badge variant="secondary">{documents.length}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {documents.length === 0 ? (
            <p className="text-muted-foreground text-center py-8">
              Aucune prescription uploadée pour le moment
            </p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {documents.map((doc) => (
                <DocumentCard key={doc.doc_id} document={doc} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
