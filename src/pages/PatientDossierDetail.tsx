import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { Loader2, ArrowLeft, FileText, AlertTriangle, CheckCircle, Clock, Beaker, ClipboardList } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { format } from "date-fns";
import { fr } from "date-fns/locale";

interface DossierData {
  doc_id: string;
  created_at_utc: string;
  status: string;
  confidence_global: number | null;
  tests: any[];
  consignes: any[];
  urgence_niveau: string | null;
  urgence_raisons: string[];
  message_patient: string | null;
}

export default function PatientDossierDetail() {
  const { docId } = useParams<{ docId: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [dossier, setDossier] = useState<DossierData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadDossier();
  }, [docId]);

  const loadDossier = async () => {
    if (!docId) return;

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setError("Non authentifié");
        return;
      }

      // Vérifier l'accès au document
      const { data: accessData, error: accessError } = await supabase
        .from("document_access")
        .select("*")
        .eq("doc_id", docId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (accessError || !accessData) {
        setError("Vous n'avez pas accès à ce document");
        return;
      }

      // Charger les données du document
      const { data: ingestionData } = await supabase
        .from("ingestions")
        .select("*")
        .eq("doc_id", docId)
        .single();

      if (!ingestionData) {
        setError("Document introuvable");
        return;
      }

      // Charger les tests
      const { data: testsData } = await supabase
        .from("parsed_tests")
        .select("tests_json")
        .eq("doc_id", docId)
        .maybeSingle();

      const tests = testsData?.tests_json as any || [];

      // Charger les règles et urgences
      const { data: rulesData } = await supabase
        .from("rules_outputs")
        .select("urgence_json, consignes_json")
        .eq("doc_id", docId)
        .maybeSingle();

      const urgenceJson = rulesData?.urgence_json as any;
      const consignesJson = rulesData?.consignes_json as any;

      // Charger le message patient
      const { data: dossierData } = await supabase
        .from("dossiers_patient")
        .select("dossier_json")
        .eq("doc_id", docId)
        .maybeSingle();

      const dossierJson = dossierData?.dossier_json as any;

      setDossier({
        doc_id: docId,
        created_at_utc: ingestionData.created_at_utc,
        status: ingestionData.status,
        confidence_global: ingestionData.confidence_global,
        tests: Array.isArray(tests) ? tests : [],
        consignes: Array.isArray(consignesJson) ? consignesJson : [],
        urgence_niveau: urgenceJson?.niveau || null,
        urgence_raisons: urgenceJson?.raisons || [],
        message_patient: dossierJson?.message_patient || null,
      });
    } catch (err: any) {
      console.error("Error loading dossier:", err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (error || !dossier) {
    return (
      <div className="container mx-auto p-6">
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>{error || "Document introuvable"}</AlertDescription>
        </Alert>
        <Button onClick={() => navigate("/patient-dashboard")} className="mt-4">
          <ArrowLeft className="h-4 w-4 mr-2" />
          Retour au dashboard
        </Button>
      </div>
    );
  }

  const getStatusIcon = () => {
    switch (dossier.status) {
      case "SUCCESS":
        return <CheckCircle className="h-5 w-5 text-success" />;
      case "PENDING":
        return <Clock className="h-5 w-5 text-warning" />;
      case "FAILED":
        return <AlertTriangle className="h-5 w-5 text-destructive" />;
      default:
        return <FileText className="h-5 w-5" />;
    }
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <Button variant="ghost" onClick={() => navigate("/patient-dashboard")}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Retour
        </Button>
      </div>

      {/* Document Info Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {getStatusIcon()}
              <div>
                <CardTitle>Prescription {dossier.doc_id.substring(0, 16)}...</CardTitle>
                <CardDescription>
                  Uploadée le {format(new Date(dossier.created_at_utc), "d MMMM yyyy 'à' HH:mm", { locale: fr })}
                </CardDescription>
              </div>
            </div>
            {dossier.urgence_niveau && (
              <Badge 
                variant={
                  dossier.urgence_niveau === "U1" ? "destructive" :
                  dossier.urgence_niveau === "U2" ? "default" : "secondary"
                }
                className="flex items-center gap-1"
              >
                <AlertTriangle className="h-3 w-3" />
                {dossier.urgence_niveau === "U1" && "Urgence U1 - Critique"}
                {dossier.urgence_niveau === "U2" && "Urgence U2 - Modérée"}
                {dossier.urgence_niveau === "U3" && "Urgence U3 - Attention"}
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {dossier.confidence_global && (
            <div>
              <p className="text-sm text-muted-foreground mb-1">Confiance de l'analyse</p>
              <div className="flex items-center gap-2">
                <div className="flex-1 bg-secondary rounded-full h-2">
                  <div
                    className="bg-primary h-2 rounded-full transition-all"
                    style={{ width: `${dossier.confidence_global * 100}%` }}
                  />
                </div>
                <span className="text-sm font-medium">
                  {Math.round(dossier.confidence_global * 100)}%
                </span>
              </div>
            </div>
          )}

          {dossier.urgence_niveau && dossier.urgence_niveau !== "U0" && (
            <Alert className={dossier.urgence_niveau === "U1" ? "border-destructive" : ""}>
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                <strong>Attention :</strong>{" "}
                {dossier.urgence_niveau === "U1" && "Urgence critique détectée"}
                {dossier.urgence_niveau === "U2" && "Urgence modérée détectée"}
                {dossier.urgence_niveau === "U3" && "Attention requise"}
                {dossier.urgence_raisons.length > 0 && (
                  <ul className="mt-2 list-disc list-inside">
                    {dossier.urgence_raisons.map((raison, idx) => (
                      <li key={idx} className="text-sm">{raison}</li>
                    ))}
                  </ul>
                )}
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Message Patient */}
      {dossier.message_patient && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Message personnalisé
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="prose prose-sm max-w-none">
              <p className="whitespace-pre-wrap">{dossier.message_patient}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Tests extraits */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Beaker className="h-5 w-5" />
            Tests extraits
            <Badge variant="secondary">{dossier.tests.length}</Badge>
          </CardTitle>
          <CardDescription>
            Liste des examens détectés sur votre prescription
          </CardDescription>
        </CardHeader>
        <CardContent>
          {dossier.tests.length === 0 ? (
            <p className="text-muted-foreground text-center py-4">
              Aucun test détecté
            </p>
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Test</TableHead>
                    <TableHead>Valeur</TableHead>
                    <TableHead>Unité</TableHead>
                    <TableHead>Confiance</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dossier.tests.map((test: any, idx: number) => {
                    const confidence = test.confidence || 0;
                    const isHighConfidence = confidence >= 0.85;
                    
                    return (
                      <TableRow key={idx}>
                        <TableCell className="font-medium">
                          <div className="flex items-center gap-2">
                            {isHighConfidence ? (
                              <CheckCircle className="h-4 w-4 text-success" />
                            ) : (
                              <AlertTriangle className="h-4 w-4 text-warning" />
                            )}
                            {test.nom_test || test.test_key || "Test inconnu"}
                          </div>
                        </TableCell>
                        <TableCell>{test.valeur || "-"}</TableCell>
                        <TableCell>
                          {test.unite ? (
                            <Badge variant="outline">{test.unite}</Badge>
                          ) : (
                            "-"
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <div className="w-16 bg-secondary rounded-full h-1.5">
                              <div
                                className={`h-1.5 rounded-full ${
                                  isHighConfidence ? "bg-success" : "bg-warning"
                                }`}
                                style={{ width: `${confidence * 100}%` }}
                              />
                            </div>
                            <span className="text-xs text-muted-foreground">
                              {Math.round(confidence * 100)}%
                            </span>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Consignes préanalytiques */}
      {dossier.consignes.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5" />
              Consignes préanalytiques
              <Badge variant="secondary">{dossier.consignes.length}</Badge>
            </CardTitle>
            <CardDescription>
              Instructions importantes à suivre avant l'analyse
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {dossier.consignes.map((consigne: any, idx: number) => {
                // Gérer les deux formats: string simple ou objet structuré
                if (typeof consigne === 'string') {
                  return (
                    <Card key={idx} className="p-4">
                      <div className="flex items-start gap-2 text-sm">
                        <FileText className="h-4 w-4 mt-0.5 text-primary flex-shrink-0" />
                        <span>{consigne}</span>
                      </div>
                    </Card>
                  );
                }
                const hasUrgentFlags = consigne.flags?.some(
                  (flag: string) => flag.toLowerCase().includes("urgent") || flag.toLowerCase().includes("critique")
                );

                return (
                  <Card key={idx} className={`p-4 ${hasUrgentFlags ? "border-destructive" : ""}`}>
                    <div className="space-y-3">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <h4 className="font-medium flex items-center gap-2">
                            {hasUrgentFlags && <AlertTriangle className="h-4 w-4 text-destructive" />}
                            {consigne.test_key || "Consignes générales"}
                          </h4>
                        </div>
                        {consigne.delai_optimal_heures && (
                          <Badge variant="outline" className="flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {consigne.delai_optimal_heures}h max
                          </Badge>
                        )}
                      </div>

                      {consigne.consignes && consigne.consignes.length > 0 && (
                        <ul className="space-y-2">
                          {consigne.consignes.map((instruction: string, i: number) => (
                            <li key={i} className="flex items-start gap-2 text-sm">
                              <FileText className="h-4 w-4 mt-0.5 text-primary flex-shrink-0" />
                              <span>{instruction}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {consigne.flags && consigne.flags.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-2 border-t">
                          {consigne.flags.map((flag: string, i: number) => (
                            <Badge
                              key={i}
                              variant={
                                flag.toLowerCase().includes("urgent") || flag.toLowerCase().includes("critique")
                                  ? "destructive"
                                  : "secondary"
                              }
                            >
                              {flag}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
