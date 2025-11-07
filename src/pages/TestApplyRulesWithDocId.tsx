import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  CheckCircle2,
  XCircle,
  Loader2,
  FileSearch,
  AlertTriangle,
  Database,
  ArrowRight,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Link } from "react-router-dom";

interface TestResult {
  doc_id: string;
  nb_tests: number;
  nb_consignes: number;
  urgence_niveau: string;
  status: "SUCCESS" | "FAILED";
  parsed_tests?: any[];
  consignes_preanalytiques?: any[];
  urgence_json?: any;
  flags_json?: any[];
  error?: string;
}

const TestApplyRulesWithDocId = () => {
  const [docId, setDocId] = useState("");
  const [loading, setLoading] = useState(false);
  const [autoCleanup, setAutoCleanup] = useState(true);
  const [result, setResult] = useState<TestResult | null>(null);
  const [recentDocs, setRecentDocs] = useState<string[]>([]);
  const [loadingRecent, setLoadingRecent] = useState(false);

  const loadRecentDocs = async () => {
    setLoadingRecent(true);
    try {
      const { data, error } = await supabase
        .from("parsed_tests")
        .select("doc_id")
        .order("created_at_utc", { ascending: false })
        .limit(5);

      if (error) throw error;
      setRecentDocs(data?.map(d => d.doc_id) || []);
    } catch (error: any) {
      console.error("[LOAD-RECENT-ERROR]", error);
      toast.error("Erreur lors du chargement des documents récents");
    } finally {
      setLoadingRecent(false);
    }
  };

  const cleanupRulesOutputs = async (targetDocId: string) => {
    console.log("[CLEANUP] Suppression des rules_outputs pour doc_id:", targetDocId);
    const { error } = await supabase
      .from("rules_outputs")
      .delete()
      .eq("doc_id", targetDocId);

    if (error) {
      console.error("[CLEANUP-ERROR]", error);
      throw new Error(`Erreur cleanup: ${error.message}`);
    }

    console.log("[CLEANUP] ✅ Nettoyage terminé");
  };

  const handleTest = async () => {
    if (!docId.trim()) {
      toast.error("Veuillez saisir un doc_id");
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      // Étape 0: Cleanup optionnel
      if (autoCleanup) {
        console.log("[TEST-DOC] Auto-cleanup activé");
        toast.info("Nettoyage des anciens rules_outputs...");
        await cleanupRulesOutputs(docId);
      }

      // Étape 1: Charger parsed_tests pour doc_id
      console.log("[TEST-DOC] Chargement parsed_tests pour doc_id:", docId);
      const { data: parsedData, error: parsedError } = await supabase
        .from("parsed_tests")
        .select("*")
        .eq("doc_id", docId)
        .maybeSingle();

      if (parsedError) throw parsedError;
      if (!parsedData) {
        throw new Error(`Aucun parsed_tests trouvé pour doc_id: ${docId}`);
      }

      const nbTests = Array.isArray(parsedData.tests_json) 
        ? parsedData.tests_json.length 
        : 0;

      console.log("[TEST-DOC] Tests chargés:", nbTests);

      // Étape 2: Appeler apply-rules avec doc_id
      console.log("[TEST-DOC] Appel apply-rules...");
      const { data: rulesData, error: rulesError } = await supabase.functions.invoke(
        "apply-rules",
        {
          body: { doc_id: docId },
        }
      );

      if (rulesError) throw rulesError;

      console.log("[TEST-DOC] Résultat apply-rules:", rulesData);

      // Étape 3: Charger rules_outputs pour vérifier (prendre le plus récent)
      const { data: outputData, error: outputError } = await supabase
        .from("rules_outputs")
        .select("*")
        .eq("doc_id", docId)
        .order("created_at_utc", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (outputError) throw outputError;
      if (!outputData) {
        throw new Error("rules_outputs non créé après apply-rules");
      }

      // Extraction des consignes préanalytiques
      const consignesJson = outputData.consignes_json as any;
      const consignesPreanalytiques = consignesJson?.tests_reconnus || [];
      const nbConsignes = consignesPreanalytiques.reduce(
        (acc: number, test: any) => acc + (test.consignes?.length || 0),
        0
      );

      // Étape 4: Vérification des critères
      const status = nbConsignes >= 1 ? "SUCCESS" : "FAILED";
      const urgenceJson = outputData.urgence_json as any;
      const urgenceNiveau = urgenceJson?.niveau || "N/A";

      const testResult: TestResult = {
        doc_id: docId,
        nb_tests: nbTests,
        nb_consignes: nbConsignes,
        urgence_niveau: urgenceNiveau,
        status,
        parsed_tests: parsedData.tests_json as any[],
        consignes_preanalytiques: consignesPreanalytiques,
        urgence_json: urgenceJson,
        flags_json: (outputData.flags_json as any[]) || [],
      };

      setResult(testResult);

      if (status === "SUCCESS") {
        toast.success("✅ Test réussi", {
          description: `${nbTests} tests, ${nbConsignes} consignes, urgence ${urgenceNiveau}`,
        });
      } else {
        toast.warning("⚠️ Critères non remplis", {
          description: `Attendu: nb_consignes≥1, obtenu: ${nbConsignes}`,
        });
      }
    } catch (error: any) {
      console.error("[TEST-DOC-ERROR]", error);
      toast.error("Erreur lors du test", {
        description: error.message,
      });
      setResult({
        doc_id: docId,
        nb_tests: 0,
        nb_consignes: 0,
        urgence_niveau: "N/A",
        status: "FAILED",
        error: error.message,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container mx-auto p-6 max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <FileSearch className="h-8 w-8" />
            Test Apply-Rules avec Doc ID
          </h1>
          <p className="text-muted-foreground mt-1">
            Exécuter apply-rules sur un document existant
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/test-apply-rules">
            <Button variant="outline" size="sm">
              Test unitaire
            </Button>
          </Link>
          <Link to="/pipeline-test">
            <Button variant="outline" size="sm">
              Pipeline complet
            </Button>
          </Link>
        </div>
      </div>

      {/* Instructions */}
      <Alert>
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription>
          <strong>Workflow :</strong> Charger parsed_tests → Appeler apply-rules → Vérifier
          nb_consignes≥1 → Afficher résumé
        </AlertDescription>
      </Alert>

      {/* Input */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Document à tester</CardTitle>
          <CardDescription>
            Saisissez un doc_id existant dans la base de données
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-2">
            <Input
              placeholder="Ex: DOC-2024-001 ou TEST-1762477649754-zmg3lw"
              value={docId}
              onChange={(e) => setDocId(e.target.value)}
              className="font-mono"
            />
            <Button onClick={handleTest} disabled={loading}>
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowRight className="h-4 w-4" />
              )}
            </Button>
          </div>

          <div className="flex items-center gap-2 p-3 border rounded-lg bg-muted/50">
            <input
              type="checkbox"
              id="autoCleanup"
              checked={autoCleanup}
              onChange={(e) => setAutoCleanup(e.target.checked)}
              className="rounded"
            />
            <label htmlFor="autoCleanup" className="text-sm flex items-center gap-2 cursor-pointer">
              <Trash2 className="h-3 w-3" />
              Nettoyer automatiquement les anciens rules_outputs avant le test
            </label>
          </div>

          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={loadRecentDocs}
              disabled={loadingRecent}
            >
              {loadingRecent ? (
                <Loader2 className="mr-2 h-3 w-3 animate-spin" />
              ) : (
                <Database className="mr-2 h-3 w-3" />
              )}
              Charger docs récents
            </Button>
          </div>

          {recentDocs.length > 0 && (
            <div className="space-y-2 border-t pt-4">
              <p className="text-sm font-medium">Documents récents :</p>
              <div className="grid gap-2">
                {recentDocs.map((id) => (
                  <Button
                    key={id}
                    variant="outline"
                    size="sm"
                    className="justify-start font-mono text-xs"
                    onClick={() => setDocId(id)}
                  >
                    {id}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Résultats */}
      {result && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg flex items-center gap-2">
                {result.status === "SUCCESS" ? (
                  <CheckCircle2 className="h-5 w-5 text-green-600" />
                ) : (
                  <XCircle className="h-5 w-5 text-red-600" />
                )}
                Résultat du test
              </CardTitle>
              <Badge variant={result.status === "SUCCESS" ? "default" : "destructive"}>
                {result.status}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {result.error ? (
              <Alert variant="destructive">
                <XCircle className="h-4 w-4" />
                <AlertDescription>{result.error}</AlertDescription>
              </Alert>
            ) : (
              <>
                {/* Résumé */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <Card>
                    <CardContent className="pt-6">
                      <p className="text-xs text-muted-foreground">Doc ID</p>
                      <p className="text-sm font-mono font-bold truncate">
                        {result.doc_id}
                      </p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="pt-6">
                      <p className="text-xs text-muted-foreground">Nb Tests</p>
                      <p className="text-2xl font-bold">{result.nb_tests}</p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="pt-6">
                      <p className="text-xs text-muted-foreground">Nb Consignes</p>
                      <p className="text-2xl font-bold">{result.nb_consignes}</p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="pt-6">
                      <p className="text-xs text-muted-foreground">Urgence</p>
                      <Badge
                        variant={
                          result.urgence_niveau === "U1"
                            ? "destructive"
                            : result.urgence_niveau === "U2"
                            ? "default"
                            : "secondary"
                        }
                        className="text-base"
                      >
                        {result.urgence_niveau}
                      </Badge>
                    </CardContent>
                  </Card>
                </div>

                {/* Critères de validation */}
                <Alert variant={result.status === "SUCCESS" ? "default" : "destructive"}>
                  <AlertDescription className="flex items-center gap-2">
                    {result.status === "SUCCESS" ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <XCircle className="h-4 w-4" />
                    )}
                    <span>
                      <strong>Critère:</strong> nb_consignes ≥ 1 →{" "}
                      {result.nb_consignes >= 1 ? "✅ Validé" : "❌ Échoué"}
                    </span>
                  </AlertDescription>
                </Alert>

                {/* Détails des consignes */}
                {result.consignes_preanalytiques && result.consignes_preanalytiques.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-sm font-medium">Consignes pré-analytiques :</h4>
                    {result.consignes_preanalytiques.map((test: any, idx: number) => (
                      <Card key={idx} className="bg-muted/50">
                        <CardContent className="pt-4">
                          <p className="text-sm font-mono font-medium mb-2">{test.test_key}</p>
                          {test.consignes && test.consignes.length > 0 && (
                            <ul className="text-xs space-y-1 pl-4">
                              {test.consignes.map((c: string, cidx: number) => (
                                <li key={cidx} className="list-disc text-muted-foreground">
                                  {c}
                                </li>
                              ))}
                            </ul>
                          )}
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}

                {/* Flags */}
                {result.flags_json && result.flags_json.length > 0 && (
                  <div>
                    <h4 className="text-sm font-medium mb-2">Flags :</h4>
                    <div className="flex flex-wrap gap-1">
                      {result.flags_json.map((flag: string, idx: number) => (
                        <Badge key={idx} variant="outline">
                          {flag}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {/* Urgence détails */}
                {result.urgence_json && (
                  <div>
                    <h4 className="text-sm font-medium mb-2">Détails urgence :</h4>
                    <pre className="text-xs bg-muted p-3 rounded overflow-auto">
                      {JSON.stringify(result.urgence_json, null, 2)}
                    </pre>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default TestApplyRulesWithDocId;
