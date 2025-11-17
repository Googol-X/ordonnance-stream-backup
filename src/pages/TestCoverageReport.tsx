import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { PlayCircle, RefreshCw, Download, AlertTriangle, CheckCircle, XCircle, StopCircle } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTestCoverageOrchestrator } from "@/hooks/useTestCoverageOrchestrator";

export default function TestCoverageReport() {
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const { startTest, continueTest, cancelTest, isRunning, currentRunId } = useTestCoverageOrchestrator();

  // Récupérer tous les runs
  const { data: runs, isLoading: runsLoading } = useQuery({
    queryKey: ['test-coverage-runs'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('test_coverage_runs')
        .select('*')
        .order('started_at', { ascending: false });
      
      if (error) throw error;
      return data;
    }
  });

  // Récupérer les résultats du run sélectionné
  const { data: results } = useQuery({
    queryKey: ['test-coverage-results', selectedRunId],
    queryFn: async () => {
      if (!selectedRunId) return null;
      
      const { data, error } = await supabase
        .from('test_coverage_results')
        .select('*')
        .eq('run_id', selectedRunId);
      
      if (error) throw error;
      return data;
    },
    enabled: !!selectedRunId
  });

  const exportToCSV = (gaps: any[]) => {
    const csvContent = [
      ['Test Key', 'Canonical Name', 'Total Occurrences', 'Detected', 'Missed', 'Detection Rate (%)'].join(','),
      ...gaps.map(g => [
        g.test_key,
        `"${g.canonical_name}"`,
        g.total_occurrences,
        g.detected,
        g.missed,
        (g.detection_rate * 100).toFixed(1)
      ].join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `coverage-gaps-${selectedRunId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Export CSV terminé');
  };

  const selectedRun = runs?.find(r => r.run_id === selectedRunId);
  const analysis = (selectedRun?.metadata_json as any)?.analysis;

  if (runsLoading) {
    return <div className="p-8 text-center">Chargement...</div>;
  }

  return (
    <div className="container mx-auto p-6">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-3xl font-bold">Test Coverage Report</h1>
          <p className="text-muted-foreground mt-2">
            Génération automatisée d'ordonnances et analyse de la couverture des tests du dictionnaire
          </p>
        </div>
      </div>

      <div className="flex gap-4 mb-6 flex-wrap">
        <Button 
          size="lg"
          onClick={() => startTest.mutate(10)}
          disabled={isRunning || startTest.isPending}
        >
          <PlayCircle className="mr-2 h-4 w-4" />
          Nouveau test (10 ordonnances)
        </Button>

        {selectedRunId && selectedRun && (
          <>
            <Button
              size="lg"
              variant="outline"
              onClick={() => continueTest.mutate({ runId: selectedRunId, numPrescriptions: 10 })}
              disabled={isRunning || continueTest.isPending}
            >
              <RefreshCw className="mr-2 h-4 w-4" />
              Continuer (+10)
            </Button>
            
            {/* Afficher progression */}
            {['GENERATING', 'GENERATED', 'PROCESSING'].includes(selectedRun.status) && (
              <Card className="flex-1 min-w-[300px]">
                <CardContent className="pt-4">
                  <div className="text-sm font-medium mb-2">
                    Progression: {(selectedRun.metadata_json as any)?.prescriptions_generated || 0}/{selectedRun.total_prescriptions}
                  </div>
                  <Progress 
                    value={((selectedRun.metadata_json as any)?.prescriptions_generated || 0) / selectedRun.total_prescriptions * 100} 
                    className="h-2"
                  />
                </CardContent>
              </Card>
            )}
          </>
        )}

        {isRunning && currentRunId && (
          <Button
            size="lg"
            variant="destructive"
            onClick={() => cancelTest.mutate(currentRunId)}
            disabled={cancelTest.isPending}
          >
            <StopCircle className="mr-2 h-4 w-4" />
            Annuler
          </Button>
        )}

        {selectedRun && analysis?.gaps && (
          <Button
            size="lg"
            variant="secondary"
            onClick={() => exportToCSV(analysis.gaps)}
          >
            <Download className="mr-2 h-4 w-4" />
            Export CSV
          </Button>
        )}
      </div>

      {/* Historique des runs */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Historique des tests</CardTitle>
          <CardDescription>Sélectionner un run pour voir les détails</CardDescription>
        </CardHeader>
        <CardContent>
          <ScrollArea className="h-[300px]">
            <div className="space-y-2">
              {runs?.map((run) => (
                <Card
                  key={run.run_id}
                  className={`cursor-pointer hover:bg-accent transition-colors ${
                    selectedRunId === run.run_id ? 'ring-2 ring-primary' : ''
                  }`}
                  onClick={() => setSelectedRunId(run.run_id)}
                >
                  <CardContent className="p-4">
                    <div className="flex justify-between items-start">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm">{run.run_id.slice(0, 8)}</span>
                          <Badge variant={
                            run.status === 'ANALYZED' ? 'default' :
                            run.status === 'ERROR' || run.status === 'CANCELLED' ? 'destructive' :
                            'secondary'
                          }>
                            {run.status}
                          </Badge>
                          {currentRunId === run.run_id && (
                            <Badge variant="outline" className="ml-2">En cours...</Badge>
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground">
                          Démarré: {new Date(run.started_at).toLocaleString()}
                        </p>
                      </div>
                      <div className="text-right space-y-1">
                        <p className="text-sm font-medium">{run.total_prescriptions} ordonnances</p>
                        <p className="text-xs text-muted-foreground">
                          {(run.metadata_json as any)?.batches?.length || 0} batch(es)
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </ScrollArea>
        </CardContent>
      </Card>

      {/* Analyse détaillée du run sélectionné */}
      {selectedRunId && selectedRun && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Analyse détaillée</CardTitle>
            <CardDescription>Run {selectedRunId}</CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="summary">
              <TabsList>
                <TabsTrigger value="summary">Résumé</TabsTrigger>
                <TabsTrigger value="gaps">Gaps de couverture</TabsTrigger>
                <TabsTrigger value="details">Détails par document</TabsTrigger>
              </TabsList>

              <TabsContent value="summary">
                {!analysis?.summary ? (
                  <div className="text-center p-8">
                    <p className="text-muted-foreground">
                      {isRunning && currentRunId === selectedRunId 
                        ? '⏳ Analyse en cours...' 
                        : 'Aucune analyse disponible'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      <Card>
                        <CardHeader className="pb-2">
                          <CardDescription>Tests testés</CardDescription>
                        </CardHeader>
                        <CardContent>
                          <div className="text-2xl font-bold">{analysis.summary.tests_tested}</div>
                        </CardContent>
                      </Card>

                      <Card>
                        <CardHeader className="pb-2">
                          <CardDescription>Bien couverts (≥{(analysis.summary.coverage_threshold * 100).toFixed(0)}%)</CardDescription>
                        </CardHeader>
                        <CardContent>
                          <div className="text-2xl font-bold text-green-600">{analysis.summary.tests_well_covered}</div>
                        </CardContent>
                      </Card>

                      <Card>
                        <CardHeader className="pb-2">
                          <CardDescription>Partiellement couverts</CardDescription>
                        </CardHeader>
                        <CardContent>
                          <div className="text-2xl font-bold text-orange-600">{analysis.summary.tests_partially_covered}</div>
                        </CardContent>
                      </Card>

                      <Card>
                        <CardHeader className="pb-2">
                          <CardDescription>Mal couverts</CardDescription>
                        </CardHeader>
                        <CardContent>
                          <div className="text-2xl font-bold text-red-600">{analysis.summary.tests_poorly_covered}</div>
                        </CardContent>
                      </Card>
                    </div>

                    <Card>
                      <CardHeader>
                        <CardTitle>Taux de couverture cumulatif</CardTitle>
                        <CardDescription>
                          {analysis.summary.tests_above_threshold} tests bien couverts sur {analysis.summary.tests_tested + analysis.summary.tests_never_tested} total
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <Progress value={analysis.summary.cumulative_coverage_rate * 100} className="h-4" />
                        <p className="text-sm text-muted-foreground mt-2">
                          {(analysis.summary.cumulative_coverage_rate * 100).toFixed(1)}% de couverture globale (seuil: {(analysis.summary.coverage_threshold * 100).toFixed(0)}%)
                        </p>
                      </CardContent>
                    </Card>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <Card>
                        <CardHeader className="pb-2">
                          <CardDescription>Taux global</CardDescription>
                        </CardHeader>
                        <CardContent>
                          <div className="text-xl font-bold">
                            {(analysis.summary.overall_coverage_rate * 100).toFixed(1)}%
                          </div>
                        </CardContent>
                      </Card>

                      <Card>
                        <CardHeader className="pb-2">
                          <CardDescription>Tests jamais testés</CardDescription>
                        </CardHeader>
                        <CardContent>
                          <div className="text-xl font-bold text-muted-foreground">
                            {analysis.summary.tests_never_tested}
                          </div>
                        </CardContent>
                      </Card>

                      <Card>
                        <CardHeader className="pb-2">
                          <CardDescription>Batches traités</CardDescription>
                        </CardHeader>
                        <CardContent>
                          <div className="text-xl font-bold">
                            {(selectedRun?.metadata_json as any)?.batches?.length || 0}
                          </div>
                        </CardContent>
                      </Card>
                    </div>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="gaps">
                {!analysis?.gaps || analysis.gaps.length === 0 ? (
                  <p className="text-muted-foreground">Aucun gap identifié</p>
                ) : (
                  <div>
                    <div className="flex justify-end mb-4">
                      <Button onClick={() => exportToCSV(analysis.gaps)} size="sm">
                        <Download className="mr-2 h-4 w-4" />
                        Export CSV
                      </Button>
                    </div>
                    <ScrollArea className="h-[500px]">
                      <div className="space-y-2">
                        {analysis.gaps.map((gap: any) => (
                          <Card key={gap.test_key}>
                            <CardContent className="p-4">
                              <div className="flex justify-between items-start">
                                <div className="space-y-1 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="font-medium">{gap.canonical_name}</span>
                                    <Badge variant="outline">{gap.test_key}</Badge>
                                    {gap.detection_rate === 0 ? (
                                      <XCircle className="h-4 w-4 text-red-500" />
                                    ) : gap.detection_rate < 0.5 ? (
                                      <AlertTriangle className="h-4 w-4 text-orange-500" />
                                    ) : (
                                      <CheckCircle className="h-4 w-4 text-yellow-500" />
                                    )}
                                  </div>
                                  <p className="text-sm text-muted-foreground">
                                    Synonymes: {gap.synonyms?.join(', ') || 'aucun'}
                                  </p>
                                </div>
                                <div className="text-right space-y-1">
                                  <p className="text-sm font-medium">
                                    {(gap.detection_rate * 100).toFixed(1)}% détection
                                  </p>
                                  <p className="text-xs text-muted-foreground">
                                    {gap.detected}/{gap.total_occurrences} détectés
                                  </p>
                                </div>
                              </div>
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    </ScrollArea>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="details">
                {!results || results.length === 0 ? (
                  <p className="text-muted-foreground">Aucun résultat disponible</p>
                ) : (
                  <ScrollArea className="h-[500px]">
                    <div className="space-y-2">
                      {results.map((result) => (
                        <Card key={result.doc_id}>
                          <CardContent className="p-4">
                            <div className="space-y-2">
                              <div className="flex justify-between">
                                <span className="font-mono text-sm">{result.doc_id}</span>
                                <Badge variant={result.error_message ? 'destructive' : 'default'}>
                                  {result.error_message ? 'Erreur' : 'OK'}
                                </Badge>
                              </div>
                              <div className="text-sm">
                                <p>Attendus: {result.tests_expected?.length || 0}</p>
                                <p>Détectés: {result.tests_detected?.length || 0}</p>
                                <p>Manqués: {result.tests_missed?.length || 0}</p>
                              </div>
                              {result.tests_missed && result.tests_missed.length > 0 && (
                                <div className="text-xs text-destructive">
                                  Tests manqués: {result.tests_missed.join(', ')}
                                </div>
                              )}
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </ScrollArea>
                )}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
