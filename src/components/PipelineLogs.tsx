import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Activity, Clock, AlertTriangle, CheckCircle, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";

interface PipelineLogsProps {
  docId: string;
  onNavigateToTests?: () => void;
}

interface PipelineEvent {
  event_id: string;
  step: string;
  status: string;
  severity: string | null;
  runtime_ms: number | null;
  payload_json: any;
  error_message: string | null;
  created_at_utc: string;
}

const PipelineLogs = ({ docId, onNavigateToTests }: PipelineLogsProps) => {
  const [events, setEvents] = useState<PipelineEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchLogs = async () => {
      setLoading(true);
      
      const { data, error } = await supabase
        .from("pipeline_events")
        .select("*")
        .eq("doc_id", docId)
        .order("created_at_utc", { ascending: true });

      if (error) {
        console.error("Erreur de chargement des logs:", error);
      } else if (data) {
        setEvents(data as PipelineEvent[]);
      }

      setLoading(false);
    };

    fetchLogs();
  }, [docId]);

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "SUCCESS":
        return <CheckCircle className="h-5 w-5 text-green-500" />;
      case "FAILED":
        return <XCircle className="h-5 w-5 text-red-500" />;
      case "WARNING":
        return <AlertTriangle className="h-5 w-5 text-yellow-500" />;
      default:
        return <Activity className="h-5 w-5 text-blue-500" />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "SUCCESS":
        return "bg-green-500";
      case "FAILED":
        return "bg-red-500";
      case "WARNING":
        return "bg-yellow-500";
      default:
        return "bg-blue-500";
    }
  };

  const getStepLabel = (step: string) => {
    const labels: Record<string, string> = {
      ingestion: "Ingestion",
      ocr: "OCR",
      parsing: "Parsing & Normalisation",
      rules: "Règles & Urgences",
      message_final: "Génération Message",
      pipeline_complete: "✅ Pipeline Complet",
      pipeline_failed: "❌ Pipeline Échoué"
    };
    return labels[step] || step;
  };

  if (loading) {
    return (
      <Card className="w-full max-w-4xl mx-auto">
        <CardHeader>
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-96 mt-2" />
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  const totalRuntime = events.reduce((sum, e) => sum + (e.runtime_ms || 0), 0);
  const hasErrors = events.some(e => e.status === "FAILED");

  return (
    <Card className="w-full max-w-4xl mx-auto">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Activity className="h-6 w-6 text-primary" />
          Logs du Pipeline
        </CardTitle>
        <CardDescription>
          Traçabilité complète de l'exécution • {events.length} événements
        </CardDescription>

        <div className="flex items-center justify-between mt-4">
          <div className="flex gap-3">
            <Badge variant={hasErrors ? "destructive" : "default"}>
              {hasErrors ? "Erreurs détectées" : "Succès"}
            </Badge>
            <Badge variant="outline" className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {totalRuntime}ms total
            </Badge>
          </div>
          {onNavigateToTests && (
            <button
              onClick={onNavigateToTests}
              className="text-sm px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors"
            >
              📊 Voir les tests extraits
            </button>
          )}
        </div>
      </CardHeader>

      <CardContent>
        <ScrollArea className="h-[500px] pr-4">
          <div className="space-y-4">
            {events.map((event, idx) => (
              <Card key={event.event_id} className={`${event.status === "FAILED" ? "border-red-500" : ""}`}>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between">
                    <div className="flex items-start gap-3 flex-1">
                      <div className="mt-1">
                        {getStatusIcon(event.status)}
                      </div>

                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <h4 className="font-semibold">
                            {idx + 1}. {getStepLabel(event.step)}
                          </h4>
                          <Badge className={getStatusColor(event.status)}>
                            {event.status}
                          </Badge>
                          {event.severity && (
                            <Badge variant="outline">
                              {event.severity}
                            </Badge>
                          )}
                        </div>

                        {event.runtime_ms && (
                          <div className="text-sm text-muted-foreground mb-2">
                            ⏱️ {event.runtime_ms}ms
                          </div>
                        )}

                        {event.error_message && (
                          <div className="text-sm text-red-600 bg-red-50 p-2 rounded mt-2">
                            ❌ {event.error_message}
                          </div>
                        )}

                        {Object.keys(event.payload_json || {}).length > 0 && (
                          <details className="mt-2">
                            <summary className="text-sm cursor-pointer text-muted-foreground hover:text-foreground">
                              Détails
                            </summary>
                            <pre className="text-xs bg-muted p-2 rounded mt-1 overflow-x-auto">
                              {JSON.stringify(event.payload_json, null, 2)}
                            </pre>
                          </details>
                        )}

                        <div className="text-xs text-muted-foreground mt-2">
                          {new Date(event.created_at_utc).toLocaleString("fr-FR")}
                        </div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
};

export default PipelineLogs;
