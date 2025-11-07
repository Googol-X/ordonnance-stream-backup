import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  CheckCircle2,
  XCircle,
  Loader2,
  Workflow,
  FileText,
  Database,
  MessageSquare,
  AlertTriangle,
  ArrowRight,
  Play,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Link } from "react-router-dom";

interface PipelineStep {
  step: string;
  status: "pending" | "running" | "success" | "error";
  duration_ms?: number;
  data?: any;
  error?: string;
}

interface PipelineResult {
  doc_id: string;
  steps: PipelineStep[];
  final_message?: string;
}

const PRESET_SCENARIOS = {
  basic: {
    label: "Bilan sanguin standard",
    tests: ["hemoglobine", "leucocytes", "glycemie", "cholesterol_total", "creatinine"],
    description: "Tests courants sans consignes particulières",
    urgent: false,
  },
  jeun: {
    label: "Bilan lipidique à jeun",
    tests: ["cholesterol_total", "hdl", "ldl", "triglycerides", "glycemie", "insuline"],
    description: "Tests nécessitant un jeûne de 10-12h",
    urgent: false,
  },
  complex: {
    label: "Bilan hormonal complet",
    tests: ["tsh", "t4_libre", "cortisol", "testosterone", "prolactine", "fsh", "lh"],
    description: "Tests avec contraintes de timing (prélèvement matin)",
    urgent: false,
  },
  urgence: {
    label: "Tests urgents (simulation)",
    tests: ["troponine_i", "d_dimeres", "crp", "procalcitonine", "lactate"],
    description: "Simule une ordonnance avec mention URGENT",
    urgent: true,
  },
};

const PipelineTest = () => {
  const [testsInput, setTestsInput] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [cleaningUp, setCleaningUp] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [result, setResult] = useState<PipelineResult | null>(null);

  const handleLoadPreset = (preset: keyof typeof PRESET_SCENARIOS) => {
    const scenario = PRESET_SCENARIOS[preset];
    setTestsInput(scenario.tests.join(", "));
    setUrgent(scenario.urgent);
    setResult(null);
  };

  const generateDocId = () => {
    return `TEST-${Date.now()}-${Math.random().toString(36).substring(7)}`;
  };

  const handleCleanupCurrent = async () => {
    if (!result?.doc_id) return;

    setCleaningUp(true);
    try {
      // Supprimer dans l'ordre inverse de création (foreign keys)
      await supabase.from("rules_outputs").delete().eq("doc_id", result.doc_id);
      await supabase.from("parsed_tests").delete().eq("doc_id", result.doc_id);
      await supabase.from("ocr_payloads").delete().eq("doc_id", result.doc_id);
      await supabase.from("ingestions").delete().eq("doc_id", result.doc_id);

      toast.success("✅ Données de test nettoyées", {
        description: `Doc ID: ${result.doc_id}`,
      });
      setResult(null);
    } catch (error: any) {
      console.error("[CLEANUP-ERROR]", error);
      toast.error("Erreur lors du nettoyage", {
        description: error.message,
      });
    } finally {
      setCleaningUp(false);
    }
  };

  const handleCleanupAll = async () => {
    if (!confirm("⚠️ Voulez-vous vraiment supprimer TOUS les tests (doc_id commençant par 'TEST-') ?")) {
      return;
    }

    setCleaningUp(true);
    try {
      // Supprimer tous les tests (doc_id LIKE 'TEST-%')
      const { error: error1 } = await supabase.from("rules_outputs").delete().like("doc_id", "TEST-%");
      if (error1) throw error1;
      
      const { error: error2 } = await supabase.from("parsed_tests").delete().like("doc_id", "TEST-%");
      if (error2) throw error2;
      
      const { error: error3 } = await supabase.from("ocr_payloads").delete().like("doc_id", "TEST-%");
      if (error3) throw error3;
      
      const { error: error4 } = await supabase.from("ingestions").delete().like("doc_id", "TEST-%");
      if (error4) throw error4;

      toast.success("✅ Tous les tests ont été nettoyés", {
        description: "Données supprimées de toutes les tables",
      });
      setResult(null);
    } catch (error: any) {
      console.error("[CLEANUP-ALL-ERROR]", error);
      toast.error("Erreur lors du nettoyage", {
        description: error.message,
      });
    } finally {
      setCleaningUp(false);
    }
  };

  const handleRunPipeline = async () => {
    if (!testsInput.trim()) {
      toast.error("Veuillez saisir au moins un test");
      return;
    }

    setLoading(true);
    setCurrentStep(0);
    setResult(null);

    const docId = generateDocId();
    const testsArray = testsInput
      .split(",")
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    const steps: PipelineStep[] = [
      { step: "Génération doc_id", status: "pending" },
      { step: "Insertion ingestion", status: "pending" },
      { step: "Insertion parsed_tests", status: "pending" },
      { step: "Insertion ocr_payload", status: "pending" },
      { step: "Appel apply-rules", status: "pending" },
      { step: "Récupération rules_output", status: "pending" },
    ];

    const pipelineResult: PipelineResult = {
      doc_id: docId,
      steps,
    };

    setResult(pipelineResult);

    try {
      // Étape 1: Génération doc_id
      setCurrentStep(0);
      steps[0].status = "running";
      setResult({ ...pipelineResult });
      await new Promise((resolve) => setTimeout(resolve, 300));
      steps[0].status = "success";
      steps[0].data = { doc_id: docId };
      setResult({ ...pipelineResult });

      // Étape 2: Insertion ingestion
      setCurrentStep(1);
      steps[1].status = "running";
      setResult({ ...pipelineResult });
      const startIngest = Date.now();
      const { error: ingestError } = await supabase.from("ingestions").insert({
        doc_id: docId,
        storage_uri: `test://pipeline/${docId}`,
        ocr_vendor: "TEST_PIPELINE",
        status: "SUCCESS",
        confidence_global: 0.95,
        pages: 1,
        runtime_ms: 100,
      });
      if (ingestError) throw ingestError;
      steps[1].status = "success";
      steps[1].duration_ms = Date.now() - startIngest;
      setResult({ ...pipelineResult });

      // Étape 3: Insertion parsed_tests
      setCurrentStep(2);
      steps[2].status = "running";
      setResult({ ...pipelineResult });
      const startParse = Date.now();
      const testsJson = testsArray.map((testKey) => ({
        test_key: testKey,
        canonical_name: testKey,
        raw_label: testKey,
        confidence: 0.95,
        panel_id: null,
      }));
      const { error: parseError } = await supabase.from("parsed_tests").insert({
        doc_id: docId,
        tests_json: testsJson,
        stats_json: {
          nb_tests_valides: testsArray.length,
          nb_low_confidence: 0,
        },
      });
      if (parseError) throw parseError;
      steps[2].status = "success";
      steps[2].duration_ms = Date.now() - startParse;
      steps[2].data = { nb_tests: testsArray.length };
      setResult({ ...pipelineResult });

      // Étape 4: Insertion ocr_payload
      setCurrentStep(3);
      steps[3].status = "running";
      setResult({ ...pipelineResult });
      const startOcr = Date.now();
      const textFull = urgent
        ? `ORDONNANCE URGENTE\n\nTests demandés:\n${testsArray.join("\n")}\n\n⚠️ URGENT - À réaliser en priorité`
        : `ORDONNANCE\n\nTests demandés:\n${testsArray.join("\n")}`;
      const { error: ocrError } = await supabase.from("ocr_payloads").insert({
        doc_id: docId,
        payload_json: {
          text_full: textFull,
          confidence: 0.95,
          pages: 1,
        },
      });
      if (ocrError) throw ocrError;
      steps[3].status = "success";
      steps[3].duration_ms = Date.now() - startOcr;
      setResult({ ...pipelineResult });

      // Étape 5: Appel apply-rules
      setCurrentStep(4);
      steps[4].status = "running";
      setResult({ ...pipelineResult });
      const startRules = Date.now();
      const { data: rulesData, error: rulesError } = await supabase.functions.invoke(
        "apply-rules",
        {
          body: { doc_id: docId },
        }
      );
      if (rulesError) throw rulesError;
      steps[4].status = "success";
      steps[4].duration_ms = Date.now() - startRules;
      steps[4].data = rulesData;
      setResult({ ...pipelineResult });

      // Étape 6: Récupération rules_output
      setCurrentStep(5);
      steps[5].status = "running";
      setResult({ ...pipelineResult });
      const startFetch = Date.now();
      const { data: outputData, error: outputError } = await supabase
        .from("rules_outputs")
        .select("*")
        .eq("doc_id", docId)
        .single();
      if (outputError) throw outputError;
      steps[5].status = "success";
      steps[5].duration_ms = Date.now() - startFetch;
      steps[5].data = outputData;
      pipelineResult.final_message = outputData.message_patient;
      setResult({ ...pipelineResult });

      toast.success("🎉 Pipeline exécuté avec succès !", {
        description: `${testsArray.length} tests traités en ${steps.reduce((acc, s) => acc + (s.duration_ms || 0), 0)}ms`,
      });
    } catch (error: any) {
      console.error("[PIPELINE-ERROR]", error);
      steps[currentStep].status = "error";
      steps[currentStep].error = error.message;
      setResult({ ...pipelineResult });
      toast.error("Erreur dans le pipeline", {
        description: error.message,
      });
    } finally {
      setLoading(false);
    }
  };

  const progressValue = result
    ? (result.steps.filter((s) => s.status === "success").length / result.steps.length) * 100
    : 0;

  return (
    <div className="container mx-auto p-6 max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Workflow className="h-8 w-8" />
            Test Pipeline Complet
          </h1>
          <p className="text-muted-foreground mt-1">
            Simulation end-to-end avec doc_id fictif
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/test-apply-rules">
            <Button variant="outline" size="sm">
              Test unitaire
            </Button>
          </Link>
          <Link to="/test-doc-id">
            <Button variant="outline" size="sm">
              Test avec Doc ID
            </Button>
          </Link>
          <Link to="/tests-dictionary">
            <Button variant="outline" size="sm">
              Dictionnaire
            </Button>
          </Link>
        </div>
      </div>

      {/* Instructions */}
      <Alert>
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription>
          Ce test simule le flux complet :{" "}
          <strong>ingestion → parsing → apply-rules → message patient</strong>. Un doc_id
          fictif est généré et les données sont insérées dans les vraies tables (nettoyage
          manuel requis).
        </AlertDescription>
      </Alert>

      {/* Presets */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Scénarios pré-configurés</CardTitle>
          <CardDescription>Chargez des cas de test réalistes</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {Object.entries(PRESET_SCENARIOS).map(([key, scenario]) => (
            <div
              key={key}
              className="flex items-center justify-between p-3 border rounded-lg"
            >
              <div className="flex-1">
                <p className="font-medium text-sm">{scenario.label}</p>
                <p className="text-xs text-muted-foreground">{scenario.description}</p>
                <div className="flex flex-wrap gap-1 mt-2">
                  {scenario.tests.slice(0, 3).map((test) => (
                    <Badge key={test} variant="secondary" className="text-xs">
                      {test}
                    </Badge>
                  ))}
                  {scenario.tests.length > 3 && (
                    <Badge variant="secondary" className="text-xs">
                      +{scenario.tests.length - 3}
                    </Badge>
                  )}
                  {scenario.urgent && (
                    <Badge variant="destructive" className="text-xs">
                      URGENT
                    </Badge>
                  )}
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleLoadPreset(key as keyof typeof PRESET_SCENARIOS)}
              >
                Charger
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Input */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Configuration du test</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <label className="text-sm font-medium mb-2 block">
              Liste de tests (test_keys normalisés, séparés par virgules)
            </label>
            <Textarea
              placeholder="hemoglobine, glycemie, cholesterol_total, creatinine, tsh"
              value={testsInput}
              onChange={(e) => setTestsInput(e.target.value)}
              rows={6}
              className="font-mono text-sm"
            />
          </div>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="urgent"
              checked={urgent}
              onChange={(e) => setUrgent(e.target.checked)}
              className="rounded"
            />
            <label htmlFor="urgent" className="text-sm">
              Simuler une ordonnance URGENTE (détection U1)
            </label>
          </div>
          <Button onClick={handleRunPipeline} disabled={loading} className="w-full" size="lg">
            {loading ? (
              <>
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                Pipeline en cours...
              </>
            ) : (
              <>
                <Play className="mr-2 h-5 w-5" />
                Lancer le pipeline complet
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {/* Résultats */}
      {result && (
        <div className="space-y-4">
          {/* Progress */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg">Progression du pipeline</CardTitle>
                <Badge variant={progressValue === 100 ? "default" : "secondary"}>
                  {Math.round(progressValue)}%
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              <Progress value={progressValue} className="h-2 mb-4" />
              <div className="space-y-2">
                {result.steps.map((step, idx) => (
                  <div
                    key={idx}
                    className={`flex items-center gap-3 p-2 rounded-lg ${
                      step.status === "success"
                        ? "bg-green-50 dark:bg-green-950"
                        : step.status === "error"
                        ? "bg-red-50 dark:bg-red-950"
                        : step.status === "running"
                        ? "bg-blue-50 dark:bg-blue-950"
                        : "bg-muted"
                    }`}
                  >
                    {step.status === "success" ? (
                      <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                    ) : step.status === "error" ? (
                      <XCircle className="h-4 w-4 text-red-600 shrink-0" />
                    ) : step.status === "running" ? (
                      <Loader2 className="h-4 w-4 animate-spin text-blue-600 shrink-0" />
                    ) : (
                      <div className="h-4 w-4 rounded-full border-2 border-muted-foreground shrink-0" />
                    )}
                    <span className="flex-1 text-sm font-medium">{step.step}</span>
                    {step.duration_ms && (
                      <Badge variant="outline" className="text-xs">
                        {step.duration_ms}ms
                      </Badge>
                    )}
                    {step.status === "running" && <ArrowRight className="h-4 w-4 animate-pulse" />}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Détails des résultats */}
          {progressValue === 100 && (
            <Tabs defaultValue="message" className="w-full">
              <TabsList className="grid w-full grid-cols-4">
                <TabsTrigger value="message">
                  <MessageSquare className="h-4 w-4 mr-2" />
                  Message
                </TabsTrigger>
                <TabsTrigger value="rules">
                  <Database className="h-4 w-4 mr-2" />
                  Rules Output
                </TabsTrigger>
                <TabsTrigger value="steps">
                  <FileText className="h-4 w-4 mr-2" />
                  Détails
                </TabsTrigger>
                <TabsTrigger value="cleanup">⚠️ Cleanup</TabsTrigger>
              </TabsList>

              <TabsContent value="message" className="mt-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Message patient généré</CardTitle>
                    <CardDescription>
                      Ce message serait envoyé au patient (email/SMS)
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <pre className="text-sm whitespace-pre-wrap bg-muted p-4 rounded-lg">
                      {result.final_message}
                    </pre>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="rules" className="mt-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Données rules_outputs</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <pre className="text-xs whitespace-pre-wrap bg-muted p-4 rounded-lg overflow-auto max-h-96">
                      {JSON.stringify(result.steps[5]?.data, null, 2)}
                    </pre>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="steps" className="mt-4 space-y-2">
                {result.steps.map((step, idx) => (
                  <Card key={idx}>
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-base">{step.step}</CardTitle>
                        <Badge
                          variant={
                            step.status === "success"
                              ? "default"
                              : step.status === "error"
                              ? "destructive"
                              : "secondary"
                          }
                        >
                          {step.status}
                        </Badge>
                      </div>
                    </CardHeader>
                    {step.data && (
                      <CardContent>
                        <pre className="text-xs bg-muted p-2 rounded overflow-auto max-h-40">
                          {JSON.stringify(step.data, null, 2)}
                        </pre>
                      </CardContent>
                    )}
                    {step.error && (
                      <CardContent>
                        <Alert variant="destructive">
                          <XCircle className="h-4 w-4" />
                          <AlertDescription>{step.error}</AlertDescription>
                        </Alert>
                      </CardContent>
                    )}
                  </Card>
                ))}
              </TabsContent>

              <TabsContent value="cleanup" className="mt-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Nettoyage des données de test</CardTitle>
                    <CardDescription>
                      Le test a inséré des données dans les vraies tables
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <Alert variant="destructive">
                      <AlertTriangle className="h-4 w-4" />
                      <AlertDescription>
                        <strong>Doc ID actuel:</strong>{" "}
                        <code className="bg-muted px-1 py-0.5 rounded">{result.doc_id}</code>
                      </AlertDescription>
                    </Alert>

                    <div className="space-y-3">
                      <div>
                        <h4 className="text-sm font-medium mb-2">Nettoyage automatique</h4>
                        <div className="flex gap-2">
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={handleCleanupCurrent}
                            disabled={cleaningUp}
                            className="flex-1"
                          >
                            {cleaningUp ? (
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="mr-2 h-4 w-4" />
                            )}
                            Nettoyer ce test
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={handleCleanupAll}
                            disabled={cleaningUp}
                            className="flex-1"
                          >
                            {cleaningUp ? (
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="mr-2 h-4 w-4" />
                            )}
                            Nettoyer tous les tests
                          </Button>
                        </div>
                        <p className="text-xs text-muted-foreground mt-2">
                          Le nettoyage supprime les données de: rules_outputs, parsed_tests, ocr_payloads, ingestions
                        </p>
                      </div>

                      <div>
                        <h4 className="text-sm font-medium mb-2">Commandes SQL (référence)</h4>
                        <pre className="text-xs bg-muted p-3 rounded overflow-auto">
                          {`-- Test actuel
DELETE FROM rules_outputs WHERE doc_id = '${result.doc_id}';
DELETE FROM parsed_tests WHERE doc_id = '${result.doc_id}';
DELETE FROM ocr_payloads WHERE doc_id = '${result.doc_id}';
DELETE FROM ingestions WHERE doc_id = '${result.doc_id}';

-- Tous les tests
DELETE FROM rules_outputs WHERE doc_id LIKE 'TEST-%';
DELETE FROM parsed_tests WHERE doc_id LIKE 'TEST-%';
DELETE FROM ocr_payloads WHERE doc_id LIKE 'TEST-%';
DELETE FROM ingestions WHERE doc_id LIKE 'TEST-%';`}
                        </pre>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          )}
        </div>
      )}
    </div>
  );
};

export default PipelineTest;
