import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { AlertCircle, CheckCircle2, Clock, FileText } from "lucide-react";

interface UrgenceResult {
  niveau: string;
  deadline_hours: number | null;
  reason: string;
}

interface TestResult {
  success: boolean;
  urgence_json?: UrgenceResult;
  nb_consignes?: number;
  nb_tests?: number;
  flags?: string[];
  consignes_json?: any;
  message_patient?: string;
}

const EXAMPLE_TESTS = [
  {
    name: "U1 - Troponine (urgence vitale)",
    tests: ["troponine"],
    expectedLevel: "U1"
  },
  {
    name: "U1 - D-dimères + lactates",
    tests: ["d_dimeres", "lactates"],
    expectedLevel: "U1"
  },
  {
    name: "U2 - CRP + procalcitonine",
    tests: ["crp", "procalcitonine"],
    expectedLevel: "U2"
  },
  {
    name: "U3 - Hémoglobine + fer sérique",
    tests: ["hemoglobine", "fer_serique"],
    expectedLevel: "U3"
  },
  {
    name: "U0 - Bilan standard",
    tests: ["hba1c", "cholesterol_total", "vitamine_d"],
    expectedLevel: "U0"
  }
];

export default function TestUrgencyDetection() {
  const [testInput, setTestInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);

  const handleTest = async (tests: string[]) => {
    setLoading(true);
    setResult(null);

    try {
      const { data, error } = await supabase.functions.invoke("apply-rules", {
        body: { tests }
      });

      if (error) throw error;

      setResult(data as TestResult);
      
      const urgence = (data as TestResult).urgence_json;
      if (urgence) {
        const color = urgence.niveau === "U1" ? "destructive" : 
                     urgence.niveau === "U2" ? "warning" : 
                     urgence.niveau === "U3" ? "default" : "secondary";
        
        toast.success(`Urgence détectée: ${urgence.niveau}`, {
          description: urgence.reason
        });
      }
    } catch (error) {
      console.error("Erreur test urgence:", error);
      toast.error("Erreur lors du test", {
        description: error instanceof Error ? error.message : "Erreur inconnue"
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCustomTest = () => {
    const tests = testInput.split(",").map(t => t.trim()).filter(Boolean);
    if (tests.length === 0) {
      toast.error("Entrez au moins un test");
      return;
    }
    handleTest(tests);
  };

  const getUrgenceBadge = (niveau: string) => {
    switch (niveau) {
      case "U1":
        return <Badge variant="destructive" className="text-lg">🚨 U1 - URGENCE VITALE</Badge>;
      case "U2":
        return <Badge variant="default" className="text-lg bg-orange-500 hover:bg-orange-600">🔴 U2 - URGENCE IMPORTANTE</Badge>;
      case "U3":
        return <Badge variant="default" className="text-lg bg-yellow-500 hover:bg-yellow-600">🟡 U3 - URGENCE DIFFÉRÉE</Badge>;
      default:
        return <Badge variant="secondary" className="text-lg">✅ U0 - BILAN STANDARD</Badge>;
    }
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Test Détection d'Urgence</h1>
          <p className="text-muted-foreground mt-2">
            Testez la détection d'urgence basée sur le dictionnaire_urgences
          </p>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Tests prédéfinis */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Tests Prédéfinis
            </CardTitle>
            <CardDescription>
              Cliquez pour tester différents scénarios d'urgence
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {EXAMPLE_TESTS.map((example, idx) => (
              <Button
                key={idx}
                variant="outline"
                className="w-full justify-start text-left h-auto py-3"
                onClick={() => handleTest(example.tests)}
                disabled={loading}
              >
                <div className="flex flex-col gap-1 w-full">
                  <div className="font-semibold">{example.name}</div>
                  <div className="text-xs text-muted-foreground">
                    Tests: {example.tests.join(", ")}
                  </div>
                </div>
              </Button>
            ))}
          </CardContent>
        </Card>

        {/* Test personnalisé */}
        <Card>
          <CardHeader>
            <CardTitle>Test Personnalisé</CardTitle>
            <CardDescription>
              Entrez une liste de test_key séparés par des virgules
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Textarea
              placeholder="troponine, d_dimeres, crp..."
              value={testInput}
              onChange={(e) => setTestInput(e.target.value)}
              rows={6}
              className="font-mono text-sm"
            />
            <Button 
              onClick={handleCustomTest} 
              disabled={loading || !testInput.trim()}
              className="w-full"
            >
              {loading ? "Test en cours..." : "Tester"}
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Résultats */}
      {result && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-green-500" />
              Résultats du Test
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Urgence détectée */}
            {result.urgence_json && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Niveau d'urgence :</span>
                  {getUrgenceBadge(result.urgence_json.niveau)}
                </div>
                
                {result.urgence_json.deadline_hours && (
                  <div className="flex items-center gap-2 text-sm">
                    <Clock className="h-4 w-4" />
                    <span className="font-medium">Délai :</span>
                    <span>{result.urgence_json.deadline_hours}h maximum</span>
                  </div>
                )}

                <div className="flex items-start gap-2 text-sm">
                  <AlertCircle className="h-4 w-4 mt-0.5" />
                  <div>
                    <span className="font-medium">Raison :</span>
                    <p className="text-muted-foreground">{result.urgence_json.reason}</p>
                  </div>
                </div>
              </div>
            )}

            <Separator />

            {/* Statistiques */}
            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-1">
                <div className="text-2xl font-bold">{result.nb_tests || 0}</div>
                <div className="text-xs text-muted-foreground">Tests reconnus</div>
              </div>
              <div className="space-y-1">
                <div className="text-2xl font-bold">{result.nb_consignes || 0}</div>
                <div className="text-xs text-muted-foreground">Consignes</div>
              </div>
              <div className="space-y-1">
                <div className="text-2xl font-bold">{result.flags?.length || 0}</div>
                <div className="text-xs text-muted-foreground">Flags</div>
              </div>
            </div>

            {/* Tests reconnus */}
            {result.consignes_json?.tests_reconnus && (
              <>
                <Separator />
                <div className="space-y-2">
                  <h4 className="font-semibold text-sm">Tests reconnus :</h4>
                  <div className="space-y-2">
                    {result.consignes_json.tests_reconnus.map((test: any, idx: number) => (
                      <div key={idx} className="flex items-center justify-between text-sm bg-secondary/50 p-2 rounded">
                        <span className="font-mono">{test.test_key}</span>
                        <Badge variant="outline">{test.consignes?.length || 0} consignes</Badge>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* Message patient preview */}
            {result.message_patient && (
              <>
                <Separator />
                <div className="space-y-2">
                  <h4 className="font-semibold text-sm">Aperçu du message patient :</h4>
                  <div className="bg-secondary/30 p-4 rounded text-sm whitespace-pre-wrap font-mono">
                    {result.message_patient.substring(0, 300)}
                    {result.message_patient.length > 300 && "..."}
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
