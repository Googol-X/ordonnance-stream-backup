import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { ArrowLeft, RefreshCw, CheckCircle2, XCircle, AlertCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";

const BLOCKED_DOCS = [
  "PATIENT-1762896372102-f7eih0i",
  "PATIENT-1762896099965-877zlhx"
];

export default function ReprocessDocuments() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<any>(null);

  const handleReprocess = async () => {
    setLoading(true);
    setResults(null);

    try {
      const { data, error } = await supabase.functions.invoke(
        "reprocess-blocked-documents",
        {
          body: { doc_ids: BLOCKED_DOCS }
        }
      );

      if (error) throw error;

      setResults(data);
      
      if (data.summary.success === BLOCKED_DOCS.length) {
        toast.success(`✅ ${data.summary.success} documents retraités avec succès`);
      } else if (data.summary.success > 0) {
        toast.warning(
          `⚠️ ${data.summary.success}/${BLOCKED_DOCS.length} documents retraités`
        );
      } else {
        toast.error("❌ Échec du retraitement");
      }
    } catch (err: any) {
      console.error("Erreur retraitement:", err);
      toast.error(`Erreur: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "success":
        return <CheckCircle2 className="h-5 w-5 text-green-500" />;
      case "partial":
        return <AlertCircle className="h-5 w-5 text-yellow-500" />;
      case "error":
        return <XCircle className="h-5 w-5 text-red-500" />;
      default:
        return null;
    }
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, "default" | "secondary" | "destructive"> = {
      success: "default",
      partial: "secondary",
      error: "destructive"
    };
    return <Badge variant={variants[status] || "secondary"}>{status}</Badge>;
  };

  return (
    <div className="container mx-auto p-6 max-w-4xl">
      <Button
        variant="ghost"
        onClick={() => navigate("/admin")}
        className="mb-6"
      >
        <ArrowLeft className="mr-2 h-4 w-4" />
        Retour
      </Button>

      <Card>
        <CardHeader>
          <CardTitle>Retraitement des Documents Bloqués</CardTitle>
          <CardDescription>
            Retraiter les documents patients dont les consignes n'ont pas été générées
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div>
            <h3 className="font-semibold mb-3">Documents à retraiter:</h3>
            <ul className="space-y-2">
              {BLOCKED_DOCS.map((docId) => (
                <li
                  key={docId}
                  className="text-sm font-mono bg-muted px-3 py-2 rounded"
                >
                  {docId}
                </li>
              ))}
            </ul>
          </div>

          <Button
            onClick={handleReprocess}
            disabled={loading}
            className="w-full"
            size="lg"
          >
            {loading ? (
              <>
                <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                Retraitement en cours...
              </>
            ) : (
              <>
                <RefreshCw className="mr-2 h-4 w-4" />
                Lancer le retraitement
              </>
            )}
          </Button>

          {results && (
            <div className="space-y-4 pt-4 border-t">
              <div className="grid grid-cols-3 gap-4 text-center">
                <div className="bg-green-50 dark:bg-green-950 p-3 rounded">
                  <div className="text-2xl font-bold text-green-600">
                    {results.summary.success}
                  </div>
                  <div className="text-sm text-muted-foreground">Réussis</div>
                </div>
                <div className="bg-yellow-50 dark:bg-yellow-950 p-3 rounded">
                  <div className="text-2xl font-bold text-yellow-600">
                    {results.summary.partial}
                  </div>
                  <div className="text-sm text-muted-foreground">Partiels</div>
                </div>
                <div className="bg-red-50 dark:bg-red-950 p-3 rounded">
                  <div className="text-2xl font-bold text-red-600">
                    {results.summary.error}
                  </div>
                  <div className="text-sm text-muted-foreground">Erreurs</div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="font-semibold">Détails:</h3>
                {results.results.map((result: any, idx: number) => (
                  <Card key={idx}>
                    <CardContent className="pt-4">
                      <div className="flex items-start justify-between mb-2">
                        <div className="flex items-center gap-2">
                          {getStatusIcon(result.status)}
                          <span className="font-mono text-sm">
                            {result.doc_id}
                          </span>
                        </div>
                        {getStatusBadge(result.status)}
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {result.message}
                      </p>
                      {result.error && (
                        <pre className="mt-2 text-xs bg-destructive/10 p-2 rounded overflow-auto">
                          {JSON.stringify(result.error, null, 2)}
                        </pre>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
