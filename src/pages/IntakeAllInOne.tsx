import { useState, useEffect } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Camera, Upload, Mail, MessageSquare, Loader2, CheckCircle, AlertCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";

interface PipelineStatus {
  doc_id: string;
  status: "WAITING" | "RUNNING" | "DONE" | "FAILED" | "REVIEW";
  step?: string;
  confidence_global?: number;
  urgence_niveau?: string;
  error_message?: string;
}

export default function IntakeAllInOne() {
  const [currentDocId, setCurrentDocId] = useState<string>("");
  const [pipelineStatus, setPipelineStatus] = useState<PipelineStatus | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const navigate = useNavigate();

  // Subscribe to realtime updates for current document
  useEffect(() => {
    if (!currentDocId) return;

    const channel = supabase
      .channel(`realtime-ingestion-${currentDocId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "realtime_ingestions",
          filter: `doc_id=eq.${currentDocId}`,
        },
        (payload) => {
          console.log("Realtime update:", payload);
          setPipelineStatus(payload.new as PipelineStatus);
        }
      )
      .subscribe();

    // Initial fetch
    supabase
      .from("realtime_ingestions")
      .select("*")
      .eq("doc_id", currentDocId)
      .single()
      .then(({ data }) => {
        if (data) setPipelineStatus(data as PipelineStatus);
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentDocId]);

  const handleCameraUpload = async (file: File) => {
    setIsUploading(true);
    try {
      const img = new Image();
      const url = URL.createObjectURL(file);
      
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = url;
      });

      const maxDim = Math.max(img.width, img.height);
      if (maxDim < 1200) {
        toast.error(`Image trop petite: ${maxDim}px. Minimum 1200px requis.`);
        return;
      }

      const formData = new FormData();
      formData.append("image", file);
      formData.append("image_width", img.width.toString());
      formData.append("image_height", img.height.toString());
      formData.append("consent_notifications", "false");

      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/scanner-upload`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          },
          body: formData,
        }
      );

      if (!response.ok) throw new Error("Upload failed");

      const result = await response.json();
      setCurrentDocId(result.doc_id);
      toast.success(`Document ${result.doc_id} en traitement`);
    } catch (error) {
      console.error("Upload error:", error);
      toast.error("Erreur lors de l'upload");
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileUpload = async (file: File) => {
    setIsUploading(true);
    try {
      if (file.size > 15 * 1024 * 1024) {
        toast.error("Fichier trop volumineux (max 15 MB)");
        return;
      }

      const formData = new FormData();
      formData.append("image", file);
      formData.append("image_width", "1200");
      formData.append("image_height", "1600");
      formData.append("consent_notifications", "false");

      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/scanner-upload`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          },
          body: formData,
        }
      );

      if (!response.ok) throw new Error("Upload failed");

      const result = await response.json();
      setCurrentDocId(result.doc_id);
      toast.success(`Document ${result.doc_id} en traitement`);
    } catch (error) {
      console.error("Upload error:", error);
      toast.error("Erreur lors de l'upload");
    } finally {
      setIsUploading(false);
    }
  };

  const getStatusBadge = () => {
    if (!pipelineStatus) return null;

    const variants: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
      WAITING: "outline",
      RUNNING: "secondary",
      DONE: "default",
      FAILED: "destructive",
      REVIEW: "secondary",
    };

    return (
      <Badge variant={variants[pipelineStatus.status] || "default"}>
        {pipelineStatus.status}
      </Badge>
    );
  };

  const getStepLabel = (step?: string) => {
    const labels: Record<string, string> = {
      ingestion: "📥 Ingestion",
      ocr: "🔍 OCR",
      parsing: "📋 Analyse",
      rules: "⚖️ Règles",
      message: "💬 Message",
      notify: "✅ Terminé",
    };
    return step ? labels[step] || step : "En attente";
  };

  return (
    <div className="min-h-screen bg-background p-8">
      <div className="max-w-7xl mx-auto">
        {/* Bandeau FREE MODE */}
        <Alert className="mb-6 border-primary bg-primary/10">
          <CheckCircle className="h-5 w-5 text-primary" />
          <AlertDescription className="text-sm">
            <strong>FREE MODE actif</strong> — Mock OCR activé + Notifications en DRY RUN (aucun appel payant)
          </AlertDescription>
        </Alert>

        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-4xl font-bold text-foreground">Entrée d'ordonnance</h1>
            <p className="text-muted-foreground mt-2">
              Capturez et traitez vos ordonnances par caméra, upload, email ou WhatsApp
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <Tabs defaultValue="camera" className="w-full">
              <TabsList className="grid w-full grid-cols-4">
                <TabsTrigger value="camera">
                  <Camera className="w-4 h-4 mr-2" />
                  Caméra
                </TabsTrigger>
                <TabsTrigger value="upload">
                  <Upload className="w-4 h-4 mr-2" />
                  Upload
                </TabsTrigger>
                <TabsTrigger value="email">
                  <Mail className="w-4 h-4 mr-2" />
                  Email
                </TabsTrigger>
                <TabsTrigger value="whatsapp">
                  <MessageSquare className="w-4 h-4 mr-2" />
                  WhatsApp
                </TabsTrigger>
              </TabsList>

              <TabsContent value="camera" className="space-y-4">
                <Card className="p-6">
                  <h3 className="text-lg font-semibold mb-4">Scanner avec la caméra</h3>
                  <p className="text-muted-foreground mb-4">
                    Prenez une photo de l'ordonnance. Image minimum 1200px.
                  </p>
                  <Input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleCameraUpload(file);
                    }}
                    disabled={isUploading}
                  />
                </Card>
              </TabsContent>

              <TabsContent value="upload" className="space-y-4">
                <Card className="p-6">
                  <h3 className="text-lg font-semibold mb-4">Upload de fichier</h3>
                  <p className="text-muted-foreground mb-4">
                    Formats acceptés: PDF, JPG, PNG (max 15 MB)
                  </p>
                  <Input
                    type="file"
                    accept="application/pdf,image/jpeg,image/png"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleFileUpload(file);
                    }}
                    disabled={isUploading}
                  />
                </Card>
              </TabsContent>

              <TabsContent value="email" className="space-y-4">
                <Card className="p-6">
                  <h3 className="text-lg font-semibold mb-4">Envoi par email</h3>
                  <Alert>
                    <Mail className="h-4 w-4" />
                    <AlertDescription>
                      Envoyez vos ordonnances à:{" "}
                      <strong>ordonnances@votre-domaine.com</strong>
                      <br />
                      Formats supportés: PDF, JPG, PNG (max 15 MB par fichier)
                    </AlertDescription>
                  </Alert>
                  <p className="text-muted-foreground mt-4 text-sm">
                    Les documents seront automatiquement traités dès réception.
                  </p>
                </Card>
              </TabsContent>

              <TabsContent value="whatsapp" className="space-y-4">
                <Card className="p-6">
                  <h3 className="text-lg font-semibold mb-4">Envoi par WhatsApp</h3>
                  <Alert>
                    <MessageSquare className="h-4 w-4" />
                    <AlertDescription>
                      Envoyez vos photos au: <strong>+33 X XX XX XX XX</strong>
                      <br />
                      Taille max: 5 MB par image
                    </AlertDescription>
                  </Alert>
                  <p className="text-muted-foreground mt-4 text-sm">
                    Vous recevrez une confirmation automatique par WhatsApp.
                  </p>
                </Card>
              </TabsContent>
            </Tabs>
          </div>

          <div className="lg:col-span-1">
            <Card className="p-6 sticky top-8">
              <h3 className="text-lg font-semibold mb-4">Résumé rapide</h3>
              
              {currentDocId && pipelineStatus ? (
                <div className="space-y-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Document ID</p>
                    <p className="font-mono text-sm">{currentDocId}</p>
                  </div>

                  <div>
                    <p className="text-sm text-muted-foreground mb-2">Statut</p>
                    {getStatusBadge()}
                  </div>

                  <div>
                    <p className="text-sm text-muted-foreground mb-2">Étape</p>
                    <p className="text-sm">{getStepLabel(pipelineStatus.step)}</p>
                  </div>

                  {pipelineStatus.confidence_global && (
                    <div>
                      <p className="text-sm text-muted-foreground mb-2">Confiance OCR</p>
                      <p className="text-sm">
                        {(pipelineStatus.confidence_global * 100).toFixed(1)}%
                      </p>
                    </div>
                  )}

                  {pipelineStatus.urgence_niveau && (
                    <div>
                      <p className="text-sm text-muted-foreground mb-2">Urgence</p>
                      <Badge variant={pipelineStatus.urgence_niveau === "U1" ? "destructive" : "outline"}>
                        {pipelineStatus.urgence_niveau}
                      </Badge>
                    </div>
                  )}

                  {pipelineStatus.status === "DONE" && (
                    <Button
                      onClick={() => navigate(`/dossier/${currentDocId}`)}
                      className="w-full"
                    >
                      <CheckCircle className="w-4 h-4 mr-2" />
                      Ouvrir le dossier
                    </Button>
                  )}

                  {pipelineStatus.status === "REVIEW" && (
                    <Alert>
                      <AlertCircle className="h-4 w-4" />
                      <AlertDescription>
                        Revue manuelle requise (confiance &lt; 75%)
                      </AlertDescription>
                    </Alert>
                  )}

                  {pipelineStatus.error_message && (
                    <Alert variant="destructive">
                      <AlertCircle className="h-4 w-4" />
                      <AlertDescription>{pipelineStatus.error_message}</AlertDescription>
                    </Alert>
                  )}
                </div>
              ) : isUploading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-8 h-8 animate-spin text-primary" />
                </div>
              ) : (
                <p className="text-muted-foreground text-center py-8">
                  Aucun document en cours de traitement
                </p>
              )}
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
