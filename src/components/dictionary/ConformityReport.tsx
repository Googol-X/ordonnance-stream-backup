import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  CheckCircle2,
  XCircle,
  Play,
  AlertTriangle,
  TrendingUp,
  FileCheck,
} from "lucide-react";
import { runAllTests, TestResult } from "@/lib/normalizationTests";
import { toast } from "sonner";

export const ConformityReport = () => {
  const [testResults, setTestResults] = useState<{
    results: TestResult[];
    summary: {
      total: number;
      passed: number;
      failed: number;
      passRate: number;
    };
  } | null>(null);
  const [isRunning, setIsRunning] = useState(false);

  const handleRunTests = async () => {
    setIsRunning(true);
    toast.info("Exécution de la suite de tests...");

    // Simuler un délai pour l'effet visuel
    await new Promise((resolve) => setTimeout(resolve, 500));

    try {
      const results = runAllTests();
      setTestResults(results);

      if (results.summary.passRate === 100) {
        toast.success("✅ Tous les tests sont passés !", {
          description: `${results.summary.passed}/${results.summary.total} tests réussis`,
        });
      } else {
        toast.warning("⚠️ Certains tests ont échoué", {
          description: `${results.summary.passed}/${results.summary.total} tests réussis (${results.summary.passRate}%)`,
        });
      }
    } catch (error: any) {
      toast.error("Erreur lors de l'exécution des tests", {
        description: error.message,
      });
    } finally {
      setIsRunning(false);
    }
  };

  const groupByCategory = (results: TestResult[]) => {
    const grouped = new Map<string, TestResult[]>();
    results.forEach((result) => {
      if (!grouped.has(result.category)) {
        grouped.set(result.category, []);
      }
      grouped.get(result.category)!.push(result);
    });
    return grouped;
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <FileCheck className="h-5 w-5" />
              Tests de Conformité
            </CardTitle>
            <CardDescription>
              Validation automatisée des règles de normalisation et validation
            </CardDescription>
          </div>
          <Button onClick={handleRunTests} disabled={isRunning}>
            {isRunning ? (
              <>
                <div className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-background border-t-foreground" />
                Test en cours...
              </>
            ) : (
              <>
                <Play className="mr-2 h-4 w-4" />
                Lancer les tests
              </>
            )}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {!testResults ? (
          <Alert>
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              Cliquez sur "Lancer les tests" pour exécuter la suite de tests automatisés
              et générer un rapport de conformité.
            </AlertDescription>
          </Alert>
        ) : (
          <div className="space-y-6">
            {/* Résumé */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <Card>
                <CardContent className="pt-6">
                  <div className="text-2xl font-bold">{testResults.summary.total}</div>
                  <p className="text-xs text-muted-foreground">Tests exécutés</p>
                </CardContent>
              </Card>
              <Card className="border-green-200 dark:border-green-800">
                <CardContent className="pt-6">
                  <div className="text-2xl font-bold text-green-600">
                    {testResults.summary.passed}
                  </div>
                  <p className="text-xs text-muted-foreground">Réussis</p>
                </CardContent>
              </Card>
              <Card className="border-red-200 dark:border-red-800">
                <CardContent className="pt-6">
                  <div className="text-2xl font-bold text-red-600">
                    {testResults.summary.failed}
                  </div>
                  <p className="text-xs text-muted-foreground">Échoués</p>
                </CardContent>
              </Card>
              <Card className="border-blue-200 dark:border-blue-800">
                <CardContent className="pt-6">
                  <div className="text-2xl font-bold text-blue-600 flex items-center gap-1">
                    {testResults.summary.passRate}%
                    <TrendingUp className="h-4 w-4" />
                  </div>
                  <p className="text-xs text-muted-foreground">Taux de réussite</p>
                </CardContent>
              </Card>
            </div>

            {/* Barre de progression */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Conformité globale</span>
                <span className="font-medium">{testResults.summary.passRate}%</span>
              </div>
              <Progress value={testResults.summary.passRate} className="h-2" />
            </div>

            {/* Résultats détaillés */}
            <Tabs defaultValue="all" className="w-full">
              <TabsList className="grid w-full grid-cols-4">
                <TabsTrigger value="all">
                  Tous ({testResults.results.length})
                </TabsTrigger>
                <TabsTrigger value="passed">
                  Réussis ({testResults.summary.passed})
                </TabsTrigger>
                <TabsTrigger value="failed">
                  Échoués ({testResults.summary.failed})
                </TabsTrigger>
                <TabsTrigger value="by-category">Par catégorie</TabsTrigger>
              </TabsList>

              <TabsContent value="all" className="space-y-2 mt-4">
                {testResults.results.map((result) => (
                  <div
                    key={result.testId}
                    className={`p-3 border rounded-lg ${
                      result.passed
                        ? "border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-950"
                        : "border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          {result.passed ? (
                            <CheckCircle2 className="h-4 w-4 text-green-600" />
                          ) : (
                            <XCircle className="h-4 w-4 text-red-600" />
                          )}
                          <span className="font-medium text-sm">{result.description}</span>
                          <Badge variant="outline" className="text-xs">
                            {result.testId}
                          </Badge>
                          <Badge variant="secondary" className="text-xs">
                            {result.category}
                          </Badge>
                        </div>
                        <div className="text-xs text-muted-foreground space-y-1 ml-6">
                          <div>
                            <span className="font-medium">Entrée:</span>{" "}
                            <code className="bg-muted px-1 py-0.5 rounded">
                              {String(result.input)}
                            </code>
                          </div>
                          {result.expected && (
                            <div>
                              <span className="font-medium">Attendu:</span>{" "}
                              <code className="bg-muted px-1 py-0.5 rounded">
                                {result.expected}
                              </code>
                            </div>
                          )}
                          {result.actual && (
                            <div>
                              <span className="font-medium">Obtenu:</span>{" "}
                              <code className="bg-muted px-1 py-0.5 rounded">
                                {result.actual}
                              </code>
                            </div>
                          )}
                          {result.error && (
                            <div className="text-red-600 dark:text-red-400">
                              <span className="font-medium">Erreur:</span> {result.error}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </TabsContent>

              <TabsContent value="passed" className="space-y-2 mt-4">
                {testResults.results
                  .filter((r) => r.passed)
                  .map((result) => (
                    <div
                      key={result.testId}
                      className="p-3 border border-green-200 dark:border-green-800 rounded-lg bg-green-50 dark:bg-green-950"
                    >
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-green-600" />
                        <span className="font-medium text-sm">{result.description}</span>
                        <Badge variant="outline" className="text-xs">
                          {result.testId}
                        </Badge>
                      </div>
                    </div>
                  ))}
              </TabsContent>

              <TabsContent value="failed" className="space-y-2 mt-4">
                {testResults.results
                  .filter((r) => !r.passed)
                  .map((result) => (
                    <div
                      key={result.testId}
                      className="p-3 border border-red-200 dark:border-red-800 rounded-lg bg-red-50 dark:bg-red-950"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <XCircle className="h-4 w-4 text-red-600" />
                            <span className="font-medium text-sm">{result.description}</span>
                            <Badge variant="outline" className="text-xs">
                              {result.testId}
                            </Badge>
                          </div>
                          <div className="text-xs text-muted-foreground space-y-1 ml-6">
                            <div>
                              <span className="font-medium">Entrée:</span>{" "}
                              <code className="bg-muted px-1 py-0.5 rounded">
                                {String(result.input)}
                              </code>
                            </div>
                            {result.expected && (
                              <div>
                                <span className="font-medium">Attendu:</span>{" "}
                                <code className="bg-muted px-1 py-0.5 rounded">
                                  {result.expected}
                                </code>
                              </div>
                            )}
                            {result.actual && (
                              <div>
                                <span className="font-medium">Obtenu:</span>{" "}
                                <code className="bg-muted px-1 py-0.5 rounded">
                                  {result.actual}
                                </code>
                              </div>
                            )}
                            {result.error && (
                              <div className="text-red-600 dark:text-red-400">
                                {result.error}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
              </TabsContent>

              <TabsContent value="by-category" className="space-y-4 mt-4">
                {Array.from(groupByCategory(testResults.results)).map(
                  ([category, categoryResults]) => {
                    const passedCount = categoryResults.filter((r) => r.passed).length;
                    const totalCount = categoryResults.length;
                    const categoryRate = (passedCount / totalCount) * 100;

                    return (
                      <Card key={category}>
                        <CardHeader className="pb-3">
                          <div className="flex items-center justify-between">
                            <CardTitle className="text-base">{category}</CardTitle>
                            <Badge
                              variant={categoryRate === 100 ? "default" : "secondary"}
                            >
                              {passedCount}/{totalCount} ({Math.round(categoryRate)}%)
                            </Badge>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-2">
                          {categoryResults.map((result) => (
                            <div
                              key={result.testId}
                              className="flex items-center gap-2 text-sm"
                            >
                              {result.passed ? (
                                <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                              ) : (
                                <XCircle className="h-4 w-4 text-red-600 shrink-0" />
                              )}
                              <span className="flex-1">{result.description}</span>
                              <code className="text-xs bg-muted px-1 py-0.5 rounded">
                                {result.testId}
                              </code>
                            </div>
                          ))}
                        </CardContent>
                      </Card>
                    );
                  }
                )}
              </TabsContent>
            </Tabs>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
