import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CheckCircle2, XCircle, AlertTriangle, GitCompare } from "lucide-react";
import { usePilotShadow } from "@/hooks/usePilotShadow";
import { usePilotDashboard } from "@/hooks/usePilotDashboard";
import { Alert, AlertDescription } from "@/components/ui/alert";

export default function PilotCompare() {
  const { recentRuns, loadRecentRuns } = usePilotShadow();
  const { oracles, loadOracles } = usePilotDashboard();
  const [selectedRun, setSelectedRun] = useState<string>("");
  const [comparisons, setComparisons] = useState<any[]>([]);

  useEffect(() => {
    loadRecentRuns();
    loadOracles();
  }, []);

  useEffect(() => {
    if (selectedRun) {
      computeComparisons();
    }
  }, [selectedRun, oracles]);

  const computeComparisons = () => {
    const run = recentRuns.find((r) => r.run_id === selectedRun);
    if (!run || !run.docs_processing) {
      setComparisons([]);
      return;
    }

    const results: any[] = [];

    for (const doc of run.docs_processing) {
      const oracle = oracles.find((o) => o.doc_id === doc.doc_id);
      if (!oracle) continue;

      const actualTests = (doc as any).tests_extracted || [];
      const expectedTests = oracle.expected_tests || [];
      const actualConsignes = (doc as any).consignes || [];
      const expectedConsignes = oracle.expected_consignes || [];

      // Calcul recall et precision pour tests
      const testsFound = expectedTests.filter((t: string) =>
        actualTests.some((a: any) => a.test_key === t || a.canonical_name === t)
      );
      const testsExtra = actualTests.filter((a: any) =>
        !expectedTests.includes(a.test_key) && !expectedTests.includes(a.canonical_name)
      );

      const recallTests = expectedTests.length > 0
        ? (testsFound.length / expectedTests.length) * 100
        : 100;
      const precisionTests = actualTests.length > 0
        ? (testsFound.length / actualTests.length) * 100
        : 0;

      // Calcul match consignes
      const consignesMatch = expectedConsignes.filter((c: string) =>
        actualConsignes.some((ac: string) => ac.includes(c) || c.includes(ac))
      );
      const consignesMatchRate = expectedConsignes.length > 0
        ? (consignesMatch.length / expectedConsignes.length) * 100
        : 100;

      // Urgence
      const urgenceMatch = (doc as any).urgence_niveau === oracle.expected_urgence;

      results.push({
        doc_id: doc.doc_id,
        oracle,
        actual: doc,
        recallTests: recallTests.toFixed(1),
        precisionTests: precisionTests.toFixed(1),
        consignesMatchRate: consignesMatchRate.toFixed(1),
        urgenceMatch,
        testsMissing: expectedTests.filter((t: string) => !testsFound.includes(t)),
        testsExtra: testsExtra.map((t: any) => t.test_key || t.canonical_name),
        consignesMissing: expectedConsignes.filter((c: string) => !consignesMatch.includes(c)),
      });
    }

    setComparisons(results);
  };

  const globalStats = comparisons.length > 0 ? {
    avgRecall: (comparisons.reduce((sum, c) => sum + parseFloat(c.recallTests), 0) / comparisons.length).toFixed(1),
    avgPrecision: (comparisons.reduce((sum, c) => sum + parseFloat(c.precisionTests), 0) / comparisons.length).toFixed(1),
    avgConsignesMatch: (comparisons.reduce((sum, c) => sum + parseFloat(c.consignesMatchRate), 0) / comparisons.length).toFixed(1),
    urgenceMatchCount: comparisons.filter((c) => c.urgenceMatch).length,
    urgenceMatchRate: ((comparisons.filter((c) => c.urgenceMatch).length / comparisons.length) * 100).toFixed(1),
  } : null;

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Comparaison Oracle vs Résultats</h1>
          <p className="text-muted-foreground">
            Analyse des écarts entre attendu et réel
          </p>
        </div>
        <Select value={selectedRun} onValueChange={setSelectedRun}>
          <SelectTrigger className="w-64">
            <SelectValue placeholder="Sélectionner un pilote..." />
          </SelectTrigger>
          <SelectContent>
            {recentRuns.map((run) => (
              <SelectItem key={run.run_id} value={run.run_id}>
                {run.pilot_name} ({run.batch_size} docs)
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {!selectedRun && (
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            Sélectionnez un pilote pour voir les comparaisons avec les oracles
          </AlertDescription>
        </Alert>
      )}

      {selectedRun && comparisons.length === 0 && (
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            Aucun oracle trouvé pour ce pilote. Importez d'abord des oracles dans la page "Oracles".
          </AlertDescription>
        </Alert>
      )}

      {selectedRun && globalStats && (
        <>
          {/* Stats Globales */}
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Recall Tests</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-foreground">{globalStats.avgRecall}%</div>
                <p className="text-xs text-muted-foreground">Tests trouvés / attendus</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Precision Tests</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-foreground">{globalStats.avgPrecision}%</div>
                <p className="text-xs text-muted-foreground">Tests corrects / extraits</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Match Consignes</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-foreground">{globalStats.avgConsignesMatch}%</div>
                <p className="text-xs text-muted-foreground">Consignes correctes</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Match Urgence</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-foreground">{globalStats.urgenceMatchRate}%</div>
                <p className="text-xs text-muted-foreground">
                  {globalStats.urgenceMatchCount} / {comparisons.length}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Documents</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-foreground">{comparisons.length}</div>
                <p className="text-xs text-muted-foreground">Comparaisons</p>
              </CardContent>
            </Card>
          </div>

          {/* Tableau Détaillé */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <GitCompare className="w-5 h-5" />
                Détail des Comparaisons
              </CardTitle>
              <CardDescription>
                Écarts document par document
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Doc ID</TableHead>
                    <TableHead>Recall Tests</TableHead>
                    <TableHead>Precision Tests</TableHead>
                    <TableHead>Match Consignes</TableHead>
                    <TableHead>Urgence</TableHead>
                    <TableHead>Détails Écarts</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {comparisons.map((comp) => (
                    <TableRow key={comp.doc_id}>
                      <TableCell className="font-mono text-sm">{comp.doc_id}</TableCell>
                      <TableCell>
                        <Badge variant={parseFloat(comp.recallTests) >= 90 ? "default" : "secondary"}>
                          {comp.recallTests}%
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={parseFloat(comp.precisionTests) >= 80 ? "default" : "secondary"}>
                          {comp.precisionTests}%
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={parseFloat(comp.consignesMatchRate) >= 80 ? "default" : "secondary"}>
                          {comp.consignesMatchRate}%
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {comp.urgenceMatch ? (
                          <CheckCircle2 className="w-5 h-5 text-green-500" />
                        ) : (
                          <XCircle className="w-5 h-5 text-red-500" />
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        {comp.testsMissing.length > 0 && (
                          <div className="text-red-600">
                            Manque: {comp.testsMissing.join(", ")}
                          </div>
                        )}
                        {comp.testsExtra.length > 0 && (
                          <div className="text-orange-600">
                            Extra: {comp.testsExtra.join(", ")}
                          </div>
                        )}
                        {comp.consignesMissing.length > 0 && (
                          <div className="text-yellow-600">
                            Consignes manquantes: {comp.consignesMissing.length}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
