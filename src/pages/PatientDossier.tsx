import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertCircle,
  Clock,
  FileText,
  CheckCircle2,
  Loader2,
  AlertTriangle,
} from "lucide-react";

interface DossierData {
  doc_id: string;
  urgence: {
    niveau: string;
    deadline_hours?: number;
    reason?: string;
  };
  consignes: string[];
  message_text: string;
  tests_extraits: any[];
  confidence_global: number;
  review_status?: string;
  generated_at: string;
}

export default function PatientDossier() {
  const { docId } = useParams<{ docId: string }>();
  const [dossier, setDossier] = useState<DossierData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  console.log("[PatientDossier] Component mounted, docId:", docId);

  useEffect(() => {
    console.log("[PatientDossier] useEffect triggered with docId:", docId);
    loadDossier();
  }, [docId]);

  const loadDossier = async () => {
    if (!docId) {
      setError("Identifiant de dossier manquant");
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);

      console.log("[PatientDossier] Calling get-dossier with docId:", docId);

      // Direct fetch to edge function URL
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      const response = await fetch(
        `${supabaseUrl}/functions/v1/get-dossier`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ doc_id: docId }),
        }
      );

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      console.log("[PatientDossier] Response:", data);

      if (data.error) throw new Error(data.error);

      setDossier(data);
    } catch (err: any) {
      console.error("Error loading dossier:", err);
      setError(err.message || "Impossible de charger le dossier");
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background p-4">
        <div className="max-w-2xl mx-auto space-y-4">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }

  if (error || !dossier) {
    return (
      <div className="min-h-screen bg-background p-4 flex items-center justify-center">
        <Card className="max-w-md p-6 text-center">
          <AlertCircle className="h-12 w-12 text-destructive mx-auto mb-4" />
          <h2 className="text-xl font-semibold mb-2">Dossier Indisponible</h2>
          <p className="text-muted-foreground mb-4">
            {error || "Nous n'avons pas pu accéder à votre dossier."}
          </p>
          <p className="text-sm text-muted-foreground">
            Vérifiez le lien reçu ou contactez votre laboratoire.
          </p>
        </Card>
      </div>
    );
  }

  const isAwaitingValidation = dossier.review_status === "PENDING";

  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-muted/20 p-4 pb-12">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Header */}
        <div className="text-center space-y-3 pt-6">
          <h1 className="text-3xl font-bold tracking-tight">
            Votre Dossier de Prélèvement
          </h1>
          <p className="text-muted-foreground">
            Informations générées automatiquement à partir de votre ordonnance
          </p>
        </div>

        {/* Awaiting Validation Alert */}
        {isAwaitingValidation && (
          <Alert>
            <Loader2 className="h-4 w-4 animate-spin" />
            <AlertDescription>
              Votre dossier est en cours de validation. Les informations
              peuvent être mises à jour prochainement.
            </AlertDescription>
          </Alert>
        )}

        {/* Urgency Card */}
        <Card className="p-6">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h2 className="text-xl font-semibold mb-2">Niveau d'Urgence</h2>
              <Badge 
                variant={
                  dossier.urgence.niveau === "U1" ? "destructive" :
                  dossier.urgence.niveau === "U2" ? "default" : "secondary"
                }
                className="text-lg px-4 py-2"
              >
                <AlertTriangle className="h-5 w-5 mr-2" />
                {dossier.urgence.niveau}
              </Badge>
            </div>
            {dossier.urgence.deadline_hours && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Clock className="h-4 w-4" />
                <span>Délai: {dossier.urgence.deadline_hours}h</span>
              </div>
            )}
          </div>

          <div className="bg-muted/50 p-4 rounded-lg">
            <p className="text-sm leading-relaxed">{dossier.message_text}</p>
          </div>

          {dossier.urgence.reason && (
            <p className="text-xs text-muted-foreground mt-3">
              Raison: {dossier.urgence.reason}
            </p>
          )}
        </Card>

        {/* Consignes */}
        <Card className="p-6">
          <div className="flex items-center gap-2 mb-4">
            <FileText className="h-5 w-5 text-primary" />
            <h2 className="text-xl font-semibold">Consignes Pré-analytiques</h2>
          </div>
          <p className="text-sm text-muted-foreground mb-4">
            Générées automatiquement à partir des tests prescrits
          </p>
          <div className="space-y-2">
            {dossier.consignes.map((consigne, idx) => (
              <div key={idx} className="flex items-start gap-2 p-3 bg-secondary/20 rounded">
                <FileText className="h-4 w-4 mt-0.5 text-primary flex-shrink-0" />
                <span className="text-sm">{consigne}</span>
              </div>
            ))}
          </div>
        </Card>

        {/* Informations */}
        <Card className="p-6">
          <h2 className="text-xl font-semibold mb-4">Informations</h2>
          <div className="space-y-3">
            <div className="flex justify-between items-center py-2 border-b">
              <span className="text-sm text-muted-foreground">
                Référence document
              </span>
              <span className="text-sm font-mono">{dossier.doc_id}</span>
            </div>

            <div className="flex justify-between items-center py-2 border-b">
              <span className="text-sm text-muted-foreground">
                Date de génération
              </span>
              <span className="text-sm">
                {new Date(dossier.generated_at).toLocaleDateString("fr-FR", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </div>

            <div className="flex justify-between items-center py-2 border-b">
              <span className="text-sm text-muted-foreground">
                Tests détectés
              </span>
              <span className="text-sm font-semibold">
                {dossier.tests_extraits.length}
              </span>
            </div>

            <div className="flex justify-between items-center py-2 border-b">
              <span className="text-sm text-muted-foreground">Statut</span>
              <Badge
                variant={
                  dossier.review_status === "VALIDATED"
                    ? "default"
                    : "secondary"
                }
              >
                {dossier.review_status === "VALIDATED" ? (
                  <>
                    <CheckCircle2 className="h-3 w-3 mr-1" />
                    Validé
                  </>
                ) : (
                  "En traitement"
                )}
              </Badge>
            </div>

            <div className="flex justify-between items-center py-2">
              <span className="text-sm text-muted-foreground">
                Qualité extraction
              </span>
              <div className="flex items-center gap-2">
                <div className="w-24 h-2 bg-muted rounded-full overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{
                      width: `${dossier.confidence_global * 100}%`,
                    }}
                  />
                </div>
                <span className="text-xs text-muted-foreground">
                  {(dossier.confidence_global * 100).toFixed(0)}%
                </span>
              </div>
            </div>
          </div>
        </Card>

        {/* Tests List */}
        {dossier.tests_extraits.length > 0 && (
          <Card className="p-6">
            <h2 className="text-xl font-semibold mb-4">Tests Prescrits</h2>
            <p className="text-sm text-muted-foreground mb-4">
              Liste des analyses détectées sur votre ordonnance
            </p>
            <div className="space-y-2">
              {dossier.tests_extraits.map((test, idx) => (
                <div key={idx} className="flex items-center justify-between p-3 border rounded">
                  <span className="font-medium">{test.nom_test || test.test_key}</span>
                  {test.confidence && (
                    <Badge variant="outline">
                      {Math.round(test.confidence * 100)}% confiance
                    </Badge>
                  )}
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Footer */}
        <div className="text-center text-xs text-muted-foreground space-y-2 pt-4">
          <p>
            Ces informations sont générées automatiquement et ne constituent
            pas un diagnostic médical.
          </p>
          <p>
            Pour toute question, contactez votre laboratoire d'analyses
            médicales.
          </p>
        </div>
      </div>
    </div>
  );
}
