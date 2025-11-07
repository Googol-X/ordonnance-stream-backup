import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  CheckCircle2,
  XCircle,
  Loader2,
  TestTube,
  AlertTriangle,
  Clock,
  BookOpen,
  Workflow,
  FileSearch,
} from "lucide-react";
import { toast } from "sonner";
import { Link } from "react-router-dom";

interface ApplyRulesResponse {
  success: boolean;
  consignes_json?: {
    tests_reconnus: Array<{
      test_key: string;
      consignes: string[];
      flags: string[];
      delai_optimal_heures: number | null;
    }>;
    tests_non_reconnus: string[];
  };
  urgence_json?: {
    niveau: string;
    score: number;
    raisons: string[];
  };
  flags_json?: string[];
  message_patient?: string;
  error?: string;
}

const PRESET_TESTS = {
  basic: {
    label: "Tests basiques (clés normalisées)",
    tests: ["natremie", "cholesterol_total", "creatinine", "tsh"],
    description: "Tests courants avec clés déjà normalisées",
  },
  accents: {
    label: "Tests avec accents originaux",
    tests: ["natrémie", "bicarbonatémie", "protéines totales"],
    description: "⚠️ Ces clés NON normalisées devraient échouer",
  },
  complex: {
    label: "Tests complexes normalisés",
    tests: [
      "beta_hcg",
      "crp_ultrasensible",
      "vitamine_d_25_oh",
      "temps_saignement",
      "gamma_gt",
    ],
    description: "Tests avec caractères spéciaux normalisés",
  },
  panel_hemato: {
    label: "Panel hémato",
    tests: ["hemoglobine", "leucocytes", "plaquettes", "ferritine", "vs"],
    description: "Tests du panel hématologie",
  },
  panel_lipides: {
    label: "Panel lipidique complet",
    tests: ["cholesterol_total", "hdl", "ldl", "triglycerides", "apo_a1", "apo_b"],
    description: "Bilan lipidique complet",
  },
};

const TestApplyRules = () => {
  const [testsInput, setTestsInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ApplyRulesResponse | null>(null);

  const handleLoadPreset = (preset: keyof typeof PRESET_TESTS) => {
    setTestsInput(PRESET_TESTS[preset].tests.join(", "));
    setResult(null);
  };

  const handleTestApplyRules = async () => {
    if (!testsInput.trim()) {
      toast.error("Veuillez saisir au moins un test");
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      const testsArray = testsInput
        .split(",")
        .map((t) => t.trim())
        .filter((t) => t.length > 0);

      console.log("[TEST-APPLY-RULES] Calling with tests:", testsArray);

      const { data, error } = await supabase.functions.invoke("apply-rules", {
        body: { tests: testsArray },
      });

      if (error) {
        console.error("[TEST-APPLY-RULES-ERROR]", error);
        throw error;
      }

      console.log("[TEST-APPLY-RULES-SUCCESS]", data);
      setResult(data);

      const reconnus = data.consignes_json?.tests_reconnus?.length || 0;
      const nonReconnus = data.consignes_json?.tests_non_reconnus?.length || 0;

      if (reconnus > 0 && nonReconnus === 0) {
        toast.success("✅ Tous les tests ont été reconnus", {
          description: `${reconnus} tests avec consignes`,
        });
      } else if (reconnus > 0 && nonReconnus > 0) {
        toast.warning("⚠️ Certains tests non reconnus", {
          description: `${reconnus} reconnus, ${nonReconnus} non reconnus`,
        });
      } else {
        toast.error("❌ Aucun test reconnu", {
          description: "Vérifiez que les test_keys sont normalisés",
        });
      }
    } catch (error: any) {
      console.error("[TEST-APPLY-RULES-ERROR]", error);
      toast.error("Erreur lors de l'appel à apply-rules", {
        description: error.message,
      });
      setResult({ success: false, error: error.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container mx-auto p-6 max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <TestTube className="h-8 w-8" />
            Test Apply-Rules
          </h1>
          <p className="text-muted-foreground mt-1">
            Validation de l'edge function avec clés normalisées
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/test-doc-id">
            <Button variant="outline" size="sm">
              <FileSearch className="h-4 w-4 mr-2" />
              Test avec Doc ID
            </Button>
          </Link>
          <Link to="/pipeline-test">
            <Button variant="outline" size="sm">
              <Workflow className="h-4 w-4 mr-2" />
              Pipeline complet
            </Button>
          </Link>
          <Link to="/tests-dictionary">
            <Button variant="outline" size="sm">
              <BookOpen className="h-4 w-4 mr-2" />
              Dictionnaire
            </Button>
          </Link>
        </div>
      </div>

      {/* Instructions */}
      <Alert>
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription>
          <strong>Important :</strong> Utilisez uniquement des{" "}
          <code className="bg-muted px-1 py-0.5 rounded">test_keys</code> normalisés
          (snake_case ASCII). Les clés avec accents ou espaces échoueront.
        </AlertDescription>
      </Alert>

      {/* Presets */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Presets de tests</CardTitle>
          <CardDescription>Chargez des exemples de tests pré-configurés</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {Object.entries(PRESET_TESTS).map(([key, preset]) => (
            <div key={key} className="flex items-center justify-between p-3 border rounded-lg">
              <div className="flex-1">
                <p className="font-medium text-sm">{preset.label}</p>
                <p className="text-xs text-muted-foreground">{preset.description}</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleLoadPreset(key as keyof typeof PRESET_TESTS)}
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
          <CardTitle className="text-lg">Liste de tests à valider</CardTitle>
          <CardDescription>
            Séparez les test_keys par des virgules (ex: natremie, cholesterol_total, tsh)
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Textarea
            placeholder="natremie, cholesterol_total, creatinine, tsh, beta_hcg, gamma_gt"
            value={testsInput}
            onChange={(e) => setTestsInput(e.target.value)}
            rows={6}
            className="font-mono text-sm"
          />
          <Button onClick={handleTestApplyRules} disabled={loading} className="w-full">
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Test en cours...
              </>
            ) : (
              <>
                <TestTube className="mr-2 h-4 w-4" />
                Tester apply-rules
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {/* Résultats */}
      {result && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg flex items-center gap-2">
                {result.success ? (
                  <CheckCircle2 className="h-5 w-5 text-green-600" />
                ) : (
                  <XCircle className="h-5 w-5 text-red-600" />
                )}
                Résultats
              </CardTitle>
              <Badge variant={result.success ? "default" : "destructive"}>
                {result.success ? "SUCCESS" : "FAILED"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            {result.error ? (
              <Alert variant="destructive">
                <XCircle className="h-4 w-4" />
                <AlertDescription>{result.error}</AlertDescription>
              </Alert>
            ) : (
              <Tabs defaultValue="consignes" className="w-full">
                <TabsList className="grid w-full grid-cols-4">
                  <TabsTrigger value="consignes">
                    Consignes (
                    {result.consignes_json?.tests_reconnus?.length || 0})
                  </TabsTrigger>
                  <TabsTrigger value="non-reconnus">
                    Non reconnus (
                    {result.consignes_json?.tests_non_reconnus?.length || 0})
                  </TabsTrigger>
                  <TabsTrigger value="urgence">Urgence</TabsTrigger>
                  <TabsTrigger value="message">Message</TabsTrigger>
                </TabsList>

                <TabsContent value="consignes" className="space-y-4 mt-4">
                  {result.consignes_json?.tests_reconnus?.map((test) => (
                    <Card key={test.test_key}>
                      <CardHeader className="pb-3">
                        <div className="flex items-center justify-between">
                          <CardTitle className="text-base font-mono">
                            {test.test_key}
                          </CardTitle>
                          {test.delai_optimal_heures && (
                            <Badge variant="secondary" className="flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {test.delai_optimal_heures}h
                            </Badge>
                          )}
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        {test.consignes.length > 0 && (
                          <div>
                            <p className="text-sm font-medium mb-2">Consignes :</p>
                            <ul className="text-sm space-y-1 pl-4">
                              {test.consignes.map((consigne, idx) => (
                                <li key={idx} className="list-disc text-muted-foreground">
                                  {consigne}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {test.flags.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-2 border-t">
                            {test.flags.map((flag, idx) => (
                              <Badge key={idx} variant="outline" className="text-xs">
                                {flag}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                  {result.consignes_json?.tests_reconnus?.length === 0 && (
                    <Alert>
                      <AlertTriangle className="h-4 w-4" />
                      <AlertDescription>Aucun test reconnu</AlertDescription>
                    </Alert>
                  )}
                </TabsContent>

                <TabsContent value="non-reconnus" className="space-y-2 mt-4">
                  {result.consignes_json?.tests_non_reconnus?.map((test, idx) => (
                    <Alert key={idx} variant="destructive">
                      <XCircle className="h-4 w-4" />
                      <AlertDescription>
                        <code className="bg-muted px-1 py-0.5 rounded">{test}</code> non
                        trouvé dans le dictionnaire
                      </AlertDescription>
                    </Alert>
                  ))}
                  {result.consignes_json?.tests_non_reconnus?.length === 0 && (
                    <Alert>
                      <CheckCircle2 className="h-4 w-4" />
                      <AlertDescription>Tous les tests ont été reconnus ✅</AlertDescription>
                    </Alert>
                  )}
                </TabsContent>

                <TabsContent value="urgence" className="mt-4">
                  {result.urgence_json && (
                    <Card>
                      <CardHeader>
                        <div className="flex items-center justify-between">
                          <CardTitle className="text-base">
                            Niveau d'urgence détecté
                          </CardTitle>
                          <Badge
                            variant={
                              result.urgence_json.niveau === "U1"
                                ? "destructive"
                                : result.urgence_json.niveau === "U2"
                                ? "default"
                                : "secondary"
                            }
                          >
                            {result.urgence_json.niveau} (Score: {result.urgence_json.score})
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent>
                        <p className="text-sm font-medium mb-2">Raisons :</p>
                        <ul className="text-sm space-y-1 pl-4">
                          {(result.urgence_json.raisons || []).map((raison, idx) => (
                            <li key={idx} className="list-disc text-muted-foreground">
                              {raison}
                            </li>
                          ))}
                        </ul>
                      </CardContent>
                    </Card>
                  )}
                </TabsContent>

                <TabsContent value="message" className="mt-4">
                  {result.message_patient && (
                    <Card>
                      <CardHeader>
                        <CardTitle className="text-base">Message patient généré</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <p className="text-sm whitespace-pre-wrap">{result.message_patient}</p>
                      </CardContent>
                    </Card>
                  )}
                </TabsContent>
              </Tabs>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default TestApplyRules;
