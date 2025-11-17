import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { PlayCircle, RefreshCw, Download, AlertTriangle, CheckCircle, XCircle } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function TestCoverageReport() {
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const queryClient = useQueryClient();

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

  // Générer des ordonnances factices
  const generatePrescriptions = useMutation({
    mutationFn: async (numPrescriptions: number) => {
      const { data, error } = await supabase.functions.invoke('generate-fake-prescriptions', {
        body: { num_prescriptions: numPrescriptions }
      });
      
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      toast.success(`${data.prescriptions_generated} ordonnances générées`);
      queryClient.invalidateQueries({ queryKey: ['test-coverage-runs'] });
      
      // Lancer automatiquement le traitement
      if (data.run_id && data.prescriptions) {
        processPrescriptions.mutate({
          run_id: data.run_id,
          prescriptions: data.prescriptions
        });
      }
    },
    onError: (error: any) => {
      toast.error(`Erreur: ${error.message}`);
    }
  });

  // Traiter les ordonnances
  const processPrescriptions = useMutation({
    mutationFn: async ({ run_id, prescriptions }: any) => {
      const { data, error } = await supabase.functions.invoke('bulk-process-prescriptions', {
        body: { run_id, prescriptions }
      });
      
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      toast.success(`${data.processed}/${data.total} ordonnances traitées`);
      queryClient.invalidateQueries({ queryKey: ['test-coverage-runs'] });
      
      // Lancer automatiquement l'analyse
      if (data.run_id) {
        analyzeGaps.mutate({ run_id: data.run_id });
      }
    },
    onError: (error: any) => {
      toast.error(`Erreur: ${error.message}`);
    }
  });

  // Analyser les gaps
  const analyzeGaps = useMutation({
    mutationFn: async ({ run_id }: { run_id: string }) => {
      const { data, error } = await supabase.functions.invoke('analyze-coverage-gaps', {
        body: { run_id }
      });
      
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      toast.success('Analyse terminée');
      queryClient.invalidateQueries({ queryKey: ['test-coverage-runs'] });
      setSelectedRunId(data.run_id);
    },
    onError: (error: any) => {
      toast.error(`Erreur: ${error.message}`);
    }
  });

  const selectedRun = runs?.find(r => r.run_id === selectedRunId);
  const analysis = selectedRun?.metadata_json && typeof selectedRun.metadata_json === 'object' && 'analysis' in selectedRun.metadata_json
    ? (selectedRun.metadata_json as any).analysis
    : null;

  const isProcessing = generatePrescriptions.isPending || 
                       processPrescriptions.isPending || 
                       analyzeGaps.isPending;

  return (
    <div className="container mx-auto py-8 px-4">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2">Test de Couverture du Dictionnaire</h1>
        <p className="text-muted-foreground">
          Génération et analyse automatique de 300 ordonnances factices pour tester la détection de tous les tests du dictionnaire
        </p>
      </div>

      {/* Actions */}
      <Card className="mb-8">
        <CardHeader>
          <CardTitle>Lancer un nouveau test</CardTitle>
          <CardDescription>
            Génère 300 ordonnances factices, les traite via le pipeline complet, et analyse les résultats
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-4">
            <Button
              onClick={() => generatePrescriptions.mutate(300)}
              disabled={isProcessing}
              size="lg"
            >
              {isProcessing ? (
                <>
                  <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                  En cours...
                </>
              ) : (
                <>
                  <PlayCircle className="mr-2 h-4 w-4" />
                  Lancer Test Complet (300 ordonnances)
                </>
              )}
            </Button>
            
            <Button
              onClick={() => generatePrescriptions.mutate(50)}
              disabled={isProcessing}
              variant="outline"
            >
              Test Pilote (50 ordonnances)
            </Button>
          </div>
          
          {isProcessing && (
            <div className="space-y-2">
              <Progress value={33} className="w-full" />
              <p className="text-sm text-muted-foreground">
                {generatePrescriptions.isPending && 'Génération des ordonnances...'}
                {processPrescriptions.isPending && 'Traitement des ordonnances...'}
                {analyzeGaps.isPending && 'Analyse des résultats...'}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Liste des runs */}
      {runs && runs.length > 0 && (
        <Card className="mb-8">
          <CardHeader>
            <CardTitle>Historique des tests</CardTitle>
          </CardHeader>
          <CardContent>
            <ScrollArea className="h-64">
              <div className="space-y-2">
                {runs.map((run) => (
                  <div
                    key={run.run_id}
                    className={`p-4 border rounded-lg cursor-pointer hover:bg-accent transition-colors ${
                      selectedRunId === run.run_id ? 'border-primary bg-accent' : ''
                    }`}
                    onClick={() => setSelectedRunId(run.run_id)}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <Badge variant={
                          run.status === 'COMPLETED' ? 'default' :
                          run.status === 'PROCESSING' ? 'secondary' : 'outline'
                        }>
                          {run.status}
                        </Badge>
                        <span className="text-sm font-mono">{run.run_id.substring(0, 8)}</span>
                      </div>
                      <span className="text-sm text-muted-foreground">
                        {new Date(run.started_at).toLocaleString()}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-4 text-sm">
                      <div>
                        <span className="text-muted-foreground">Ordonnances:</span>
                        <span className="ml-2 font-medium">{run.processed_prescriptions}/{run.total_prescriptions}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Tests attendus:</span>
                        <span className="ml-2 font-medium">{run.total_tests_expected}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Tests détectés:</span>
                        <span className="ml-2 font-medium">{run.total_tests_detected}</span>
                      </div>
                      <div>
                        {run.status === 'COMPLETED' && (
                          <span className="text-sm text-green-600 font-medium">
                            {((run.total_tests_detected / run.total_tests_expected) * 100).toFixed(1)}% détection
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>
      )}

      {/* Analyse détaillée */}
      {selectedRun && analysis && (
        <Tabs defaultValue="summary" className="w-full">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="summary">Résumé</TabsTrigger>
            <TabsTrigger value="gaps">Tests Manqués</TabsTrigger>
            <TabsTrigger value="details">Détails</TabsTrigger>
          </TabsList>

          <TabsContent value="summary" className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Tests Testés</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{analysis.coverage_summary.tests_tested}</div>
                  <p className="text-xs text-muted-foreground">
                    sur {analysis.coverage_summary.total_tests_in_dictionary} au total
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Détection 100%</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-green-600 flex items-center gap-2">
                    <CheckCircle className="h-5 w-5" />
                    {analysis.coverage_summary.tests_detected_100_percent}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Détection Partielle</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-orange-600 flex items-center gap-2">
                    <AlertTriangle className="h-5 w-5" />
                    {analysis.coverage_summary.tests_detected_partial}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Jamais Détecté</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-red-600 flex items-center gap-2">
                    <XCircle className="h-5 w-5" />
                    {analysis.coverage_summary.tests_detected_0_percent}
                  </div>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Taux de Détection Global</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  <Progress value={analysis.coverage_summary.overall_detection_rate * 100} className="w-full" />
                  <p className="text-2xl font-bold text-center">
                    {(analysis.coverage_summary.overall_detection_rate * 100).toFixed(1)}%
                  </p>
                  <p className="text-sm text-center text-muted-foreground">
                    {analysis.coverage_summary.total_detected} tests détectés sur {analysis.coverage_summary.total_occurrences} occurrences
                  </p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="gaps" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Tests avec Problèmes de Détection</CardTitle>
                <CardDescription>
                  Top {analysis.gaps.length} tests avec le plus bas taux de détection
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ScrollArea className="h-[500px]">
                  <div className="space-y-4">
                    {analysis.gaps.map((gap: any) => (
                      <Card key={gap.test_key} className="border-l-4 border-l-red-500">
                        <CardContent className="pt-6">
                          <div className="flex justify-between items-start mb-4">
                            <div>
                              <h4 className="font-semibold">{gap.canonical_name}</h4>
                              <p className="text-sm text-muted-foreground font-mono">{gap.test_key}</p>
                            </div>
                            <Badge variant={
                              gap.detection_rate === 0 ? 'destructive' :
                              gap.detection_rate < 0.5 ? 'secondary' : 'outline'
                            }>
                              {(gap.detection_rate * 100).toFixed(0)}% détecté
                            </Badge>
                          </div>
                          
                          <div className="grid grid-cols-3 gap-4 mb-4">
                            <div>
                              <span className="text-sm text-muted-foreground">Occurrences:</span>
                              <span className="ml-2 font-medium">{gap.total_occurrences}</span>
                            </div>
                            <div>
                              <span className="text-sm text-muted-foreground">Détecté:</span>
                              <span className="ml-2 font-medium text-green-600">{gap.detected}</span>
                            </div>
                            <div>
                              <span className="text-sm text-muted-foreground">Manqué:</span>
                              <span className="ml-2 font-medium text-red-600">{gap.missed}</span>
                            </div>
                          </div>
                          
                          <div className="mb-2">
                            <span className="text-sm font-medium">Synonymes actuels:</span>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {gap.synonyms.length > 0 ? (
                                gap.synonyms.map((syn: string, i: number) => (
                                  <Badge key={i} variant="outline" className="text-xs">
                                    {syn}
                                  </Badge>
                                ))
                              ) : (
                                <span className="text-sm text-muted-foreground italic">Aucun synonyme</span>
                              )}
                            </div>
                          </div>
                          
                          <Button
                            size="sm"
                            variant="outline"
                            className="w-full"
                            onClick={async () => {
                              const { data, error } = await supabase.functions.invoke('enrich-dictionary-from-gaps', {
                                body: { run_id: selectedRunId, test_key: gap.test_key }
                              });
                              
                              if (error) {
                                toast.error(`Erreur: ${error.message}`);
                              } else {
                                toast.success(`${data.enrichment.new_synonyms_count} synonymes suggérés pour ${gap.canonical_name}`);
                                console.log('SQL à exécuter:', data.enrichment.sql_update);
                                console.log('Ajouts parse-prescription:', data.enrichment.parse_prescription_additions);
                              }
                            }}
                          >
                            <Download className="mr-2 h-4 w-4" />
                            Suggérer des Synonymes
                          </Button>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="details">
            <Card>
              <CardHeader>
                <CardTitle>Résultats Détaillés</CardTitle>
              </CardHeader>
              <CardContent>
                <ScrollArea className="h-[500px]">
                  <div className="space-y-2">
                    {results?.map((result) => (
                      <div key={result.result_id} className="p-4 border rounded-lg">
                        <div className="flex justify-between items-center mb-2">
                          <span className="font-mono text-sm">{result.doc_id}</span>
                          <Badge variant={result.tests_missed.length === 0 ? 'default' : 'destructive'}>
                            {result.tests_detected.length}/{result.tests_expected.length} détectés
                          </Badge>
                        </div>
                        {result.tests_missed.length > 0 && (
                          <div className="text-sm text-red-600">
                            Manqués: {result.tests_missed.join(', ')}
                          </div>
                        )}
                        {result.error_message && (
                          <div className="text-sm text-red-600 mt-2">
                            Erreur: {result.error_message}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}