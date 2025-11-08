import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { RefreshCw, Eye, FolderOpen, Camera, Upload, Mail, MessageSquare } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";

interface RealtimeIngestion {
  id: string;
  doc_id: string;
  source: string;
  status: "WAITING" | "RUNNING" | "DONE" | "FAILED" | "REVIEW";
  step?: string;
  runtime_ms?: number;
  confidence_global?: number;
  urgence_niveau?: string;
  error_code?: string;
  error_message?: string;
  updated_at_utc: string;
  created_at_utc: string;
}

export default function RealtimeIngestions() {
  const [ingestions, setIngestions] = useState<RealtimeIngestion[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    fetchIngestions();

    // Subscribe to realtime updates
    const channel = supabase
      .channel("realtime-ingestions-all")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "realtime_ingestions" },
        (payload) => {
          console.log("Realtime update:", payload);
          
          if (payload.eventType === "INSERT") {
            setIngestions((prev) => [payload.new as RealtimeIngestion, ...prev]);
          } else if (payload.eventType === "UPDATE") {
            setIngestions((prev) =>
              prev.map((ing) =>
                ing.doc_id === (payload.new as RealtimeIngestion).doc_id
                  ? (payload.new as RealtimeIngestion)
                  : ing
              )
            );
          } else if (payload.eventType === "DELETE") {
            setIngestions((prev) =>
              prev.filter((ing) => ing.id !== (payload.old as RealtimeIngestion).id)
            );
          }
        }
      )
      .subscribe();

    // Fallback: refresh every 2s if realtime fails
    const fallbackInterval = setInterval(fetchIngestions, 2000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(fallbackInterval);
    };
  }, []);

  const fetchIngestions = async () => {
    try {
      const { data, error } = await supabase
        .from("realtime_ingestions")
        .select("*")
        .order("updated_at_utc", { ascending: false })
        .limit(50);

      if (error) throw error;
      setIngestions((data || []) as RealtimeIngestion[]);
    } catch (error) {
      console.error("Error fetching ingestions:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const replayPipeline = async (doc_id: string) => {
    try {
      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/pipeline-orchestrator`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          },
          body: JSON.stringify({ doc_id }),
        }
      );

      if (!response.ok) throw new Error("Replay failed");
      toast.success("Pipeline relancé");
    } catch (error) {
      toast.error("Erreur lors du replay");
    }
  };

  const getSourceIcon = (source: string) => {
    switch (source) {
      case "camera":
        return <Camera className="w-4 h-4" />;
      case "manual_upload":
        return <Upload className="w-4 h-4" />;
      case "email_inbox":
        return <Mail className="w-4 h-4" />;
      case "whatsapp_mms":
        return <MessageSquare className="w-4 h-4" />;
      default:
        return null;
    }
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
      WAITING: "outline",
      RUNNING: "secondary",
      DONE: "default",
      FAILED: "destructive",
      REVIEW: "secondary",
    };

    return <Badge variant={variants[status] || "default"}>{status}</Badge>;
  };

  const getStepLabel = (step?: string) => {
    const labels: Record<string, string> = {
      ingestion: "Ingestion",
      ocr: "OCR",
      parsing: "Parsing",
      rules: "Règles",
      message: "Message",
      notify: "Notification",
    };
    return step ? labels[step] || step : "-";
  };

  const getUrgenceBadge = (niveau?: string) => {
    if (!niveau) return <span className="text-muted-foreground">-</span>;

    const variants: Record<string, "default" | "destructive" | "secondary" | "outline"> = {
      U0: "outline",
      U2: "secondary",
      U3: "default",
      U1: "destructive",
    };

    return <Badge variant={variants[niveau] || "outline"}>{niveau}</Badge>;
  };

  return (
    <div className="min-h-screen bg-background p-8">
      <div className="max-w-7xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-4xl font-bold text-foreground">Ingestions temps réel</h1>
            <p className="text-muted-foreground mt-2">
              Suivi en direct du traitement des ordonnances
            </p>
          </div>
          <Button onClick={fetchIngestions} variant="outline">
            <RefreshCw className="w-4 h-4 mr-2" />
            Actualiser
          </Button>
        </div>

        <Card className="mb-6 bg-amber-50 border-amber-200">
          <CardContent className="py-4">
            <div className="flex items-center gap-3">
              <Badge variant="secondary" className="bg-amber-100 text-amber-800">DRY-RUN ACTIVE</Badge>
              <span className="text-sm text-amber-800">
                Mode GRATUIT: Notifications simulées uniquement (aucun envoi réel Email/SMS/WhatsApp)
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Heure</TableHead>
                <TableHead>Document ID</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead>Étape</TableHead>
                <TableHead>Conf. OCR</TableHead>
                <TableHead>Urgence</TableHead>
                <TableHead>Erreur</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-8">
                    Chargement...
                  </TableCell>
                </TableRow>
              ) : ingestions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                    Aucune ingestion récente
                  </TableCell>
                </TableRow>
              ) : (
                ingestions.map((ing) => (
                  <TableRow key={ing.id}>
                    <TableCell className="text-sm text-muted-foreground">
                      {formatDistanceToNow(new Date(ing.updated_at_utc), {
                        addSuffix: true,
                        locale: fr,
                      })}
                    </TableCell>
                    <TableCell>
                      <button
                        onClick={() => navigate(`/dossier/${ing.doc_id}`)}
                        className="font-mono text-sm text-primary hover:underline"
                      >
                        {ing.doc_id}
                      </button>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {getSourceIcon(ing.source)}
                        <span className="text-sm">{ing.source}</span>
                      </div>
                    </TableCell>
                    <TableCell>{getStatusBadge(ing.status)}</TableCell>
                    <TableCell className="text-sm">{getStepLabel(ing.step)}</TableCell>
                    <TableCell className="text-sm">
                      {ing.confidence_global
                        ? `${(ing.confidence_global * 100).toFixed(1)}%`
                        : "-"}
                    </TableCell>
                    <TableCell>{getUrgenceBadge(ing.urgence_niveau)}</TableCell>
                    <TableCell>
                      {ing.error_message ? (
                        <span className="text-sm text-destructive truncate max-w-[200px] block">
                          {ing.error_message}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-2">
                        {ing.status === "FAILED" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => replayPipeline(ing.doc_id)}
                          >
                            <RefreshCw className="w-3 h-3" />
                          </Button>
                        )}
                        {ing.status === "REVIEW" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => navigate(`/review/${ing.doc_id}`)}
                          >
                            <Eye className="w-3 h-3" />
                          </Button>
                        )}
                        {(ing.status === "DONE" || ing.status === "REVIEW") && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => navigate(`/dossier/${ing.doc_id}`)}
                          >
                            <FolderOpen className="w-3 h-3" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Card>
      </div>
    </div>
  );
}
