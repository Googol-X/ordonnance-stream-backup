import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import {
  PlayCircle,
  CheckCircle2,
  XCircle,
  Loader2,
  AlertCircle,
  Lock,
  Upload,
  Activity,
  FileText
} from "lucide-react";

interface TestStep {
  id: string;
  name: string;
  status: 'pending' | 'running' | 'success' | 'error';
  message?: string;
  duration?: number;
}

export default function TestPilotWorkflow() {
  const { toast } = useToast();
  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<TestStep[]>([
    { id: 'freeze', name: '1. Freeze Configs (DICT_v1.0, RULES_v1.0, SANITIZATION_v1.0)', status: 'pending' },
    { id: 'generate_docs', name: '2. Générer 4 documents de test (1 par canal)', status: 'pending' },
    { id: 'upload', name: '3. Upload batch vers Storage', status: 'pending' },
    { id: 'pilot', name: '4. Lancer pilote shadow', status: 'pending' },
    { id: 'monitor', name: '5. Vérifier progression temps réel', status: 'pending' },
    { id: 'kpis', name: '6. Valider KPIs finaux', status: 'pending' },
    { id: 'go_no_go', name: '7. Évaluer Go/No-Go', status: 'pending' }
  ]);
  const [currentStep, setCurrentStep] = useState(0);
  const [pilotRunId, setPilotRunId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<any>(null);

  const updateStep = (index: number, status: TestStep['status'], message?: string, duration?: number) => {
    setSteps(prev => {
      const newSteps = [...prev];
      newSteps[index] = { ...newSteps[index], status, message, duration };
      return newSteps;
    });
  };

  const runWorkflow = async () => {
    setRunning(true);
    setCurrentStep(0);
    setTestResults(null);

    try {
      // ============================================
      // STEP 1: Freeze Configs
      // ============================================
      setCurrentStep(0);
      updateStep(0, 'running');
      const freezeStart = Date.now();

      const { data: freezeData, error: freezeError } = await supabase.functions.invoke('freeze-configs', {
        body: { force: true }
      });

      if (freezeError) throw new Error(`Freeze error: ${freezeError.message}`);

      const freezeDuration = Date.now() - freezeStart;
      
      if (!freezeData.success) {
        throw new Error(`Freeze failed: ${JSON.stringify(freezeData.results.errors)}`);
      }

      updateStep(0, 'success', `Dict: ${freezeData.results.dict.status}, Rules: ${freezeData.results.rules.status}, Sanitization: ${freezeData.results.sanitization.status}`, freezeDuration);
      console.log('[TEST] Freeze configs done:', freezeData);

      await new Promise(resolve => setTimeout(resolve, 1000));

      // ============================================
      // STEP 2: Générer documents de test
      // ============================================
      setCurrentStep(1);
      updateStep(1, 'running');
      const genStart = Date.now();

      // Créer 4 images PNG de test avec contenu textuel
      const testDocs = [
        { source: 'camera', content: 'TEST CAMERA - GLYCEMIE CHOLESTEROL TROPONINE_I D_DIMERES NT_PROBNP' },
        { source: 'upload', content: 'TEST UPLOAD - HEMOGLOBINE CREATININE TSH FERRITINE' },
        { source: 'email', content: 'TEST EMAIL - ALAT ASAT GAMMA_GT BILIRUBINE_TOTALE' },
        { source: 'whatsapp', content: 'TEST WHATSAPP - TP TCA INR FIBRINOGENE D_DIMERES' }
      ];

      // Fonction helper pour créer une image PNG à partir de texte
      const createImageFromText = (text: string): Promise<Blob> => {
        return new Promise((resolve) => {
          const canvas = document.createElement('canvas');
          canvas.width = 800;
          canvas.height = 600;
          const ctx = canvas.getContext('2d')!;
          
          // Fond blanc
          ctx.fillStyle = 'white';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          
          // Texte noir
          ctx.fillStyle = 'black';
          ctx.font = '20px Arial';
          ctx.textAlign = 'center';
          
          // Wrapper le texte sur plusieurs lignes
          const words = text.split(' ');
          let line = '';
          let y = 100;
          
          words.forEach((word) => {
            const testLine = line + word + ' ';
            const metrics = ctx.measureText(testLine);
            
            if (metrics.width > canvas.width - 100) {
              ctx.fillText(line, canvas.width / 2, y);
              line = word + ' ';
              y += 30;
            } else {
              line = testLine;
            }
          });
          ctx.fillText(line, canvas.width / 2, y);
          
          // Convertir en blob PNG
          canvas.toBlob((blob) => resolve(blob!), 'image/png');
        });
      };

      // Générer les images de test
      const testBlobs = await Promise.all(
        testDocs.map(async (doc, idx) => {
          const imageBlob = await createImageFromText(doc.content);
          return new File([imageBlob], `test_${doc.source}_${Date.now()}.png`, { type: 'image/png' });
        })
      );

      const genDuration = Date.now() - genStart;
      updateStep(1, 'success', `4 images PNG créées: camera, upload, email, whatsapp`, genDuration);
      console.log('[TEST] Test docs generated:', testBlobs);

      await new Promise(resolve => setTimeout(resolve, 1000));

      // ============================================
      // STEP 3: Upload batch vers Storage
      // ============================================
      setCurrentStep(2);
      updateStep(2, 'running');
      const uploadStart = Date.now();

      const uploadedDocs = await Promise.all(
        testBlobs.map(async (file, idx) => {
          const filePath = `TEST-pilot/${Date.now()}-${idx}-${file.name}`;
          const { error: uploadError } = await supabase.storage
            .from('ordonnances')
            .upload(filePath, file);

          if (uploadError) throw uploadError;

          const { data: urlData } = supabase.storage
            .from('ordonnances')
            .getPublicUrl(filePath);

          return {
            doc_id: `TEST-${Date.now()}-${idx}`,
            source: testDocs[idx].source,
            file_url: urlData.publicUrl
          };
        })
      );

      const uploadDuration = Date.now() - uploadStart;
      updateStep(2, 'success', `4 fichiers uploadés vers ordonnances bucket`, uploadDuration);
      console.log('[TEST] Upload done:', uploadedDocs);

      await new Promise(resolve => setTimeout(resolve, 1000));

      // ============================================
      // STEP 4: Lancer pilote shadow
      // ============================================
      setCurrentStep(3);
      updateStep(3, 'running');
      const pilotStart = Date.now();

      const { data: pilotData, error: pilotError } = await supabase.functions.invoke('run-pilot-shadow', {
        body: {
          batch_docs: uploadedDocs,
          pilot_name: `Test-Workflow-${Date.now()}`
        }
      });

      if (pilotError) throw new Error(`Pilot error: ${pilotError.message}`);

      if (!pilotData.success) {
        throw new Error(`Pilot failed: ${pilotData.error}`);
      }

      const pilotDuration = Date.now() - pilotStart;
      setPilotRunId(pilotData.run_id);
      updateStep(3, 'success', `Run ID: ${pilotData.run_id}`, pilotDuration);
      console.log('[TEST] Pilot started:', pilotData);

      // ============================================
      // STEP 5: Vérifier progression temps réel
      // ============================================
      setCurrentStep(4);
      updateStep(4, 'running');
      const monitorStart = Date.now();

      // Attendre que le pilote termine (max 2 minutes)
      let finalRun = null;
      let attempts = 0;
      const maxAttempts = 24; // 24 * 5s = 2 minutes

      while (attempts < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, 5000)); // Check every 5s

        const { data: runData, error: runError } = await supabase
          .from('pilot_shadow_runs')
          .select('*')
          .eq('run_id', pilotData.run_id)
          .single();

        if (runError) {
          console.error('[TEST] Error fetching run:', runError);
          break;
        }

        console.log('[TEST] Run status:', runData.final_status, 'Progress:', runData.progress_pct);

        if (runData.final_status !== 'RUNNING') {
          finalRun = runData;
          break;
        }

        attempts++;
        updateStep(4, 'running', `Progress: ${runData.progress_pct}%`);
      }

      if (!finalRun) {
        throw new Error('Timeout waiting for pilot completion (2 min)');
      }

      const monitorDuration = Date.now() - monitorStart;
      updateStep(4, 'success', `Status: ${finalRun.final_status}, Progress: ${finalRun.progress_pct}%`, monitorDuration);
      console.log('[TEST] Pilot completed:', finalRun);

      await new Promise(resolve => setTimeout(resolve, 1000));

      // ============================================
      // STEP 6: Valider KPIs finaux
      // ============================================
      setCurrentStep(5);
      updateStep(5, 'running');
      const kpisStart = Date.now();

      const kpis = {
        pass_rate: finalRun.pass_rate,
        latency_p95_ms: finalRun.latency_p95_ms,
        latency_avg_ms: finalRun.latency_avg_ms,
        avg_confidence: finalRun.avg_confidence,
        consignes_count_avg: finalRun.consignes_count_avg,
        no_pii_in_logs: finalRun.no_pii_in_logs
      };

      const kpisDuration = Date.now() - kpisStart;
      updateStep(5, 'success', 
        `Pass: ${((kpis.pass_rate || 0) * 100).toFixed(0)}%, ` +
        `P95: ${(kpis.latency_p95_ms / 1000).toFixed(1)}s, ` +
        `Conf: ${((kpis.avg_confidence || 0) * 100).toFixed(0)}%, ` +
        `Consignes: ${kpis.consignes_count_avg?.toFixed(1)}, ` +
        `PII: ${kpis.no_pii_in_logs ? '✓' : '✗'}`,
        kpisDuration
      );
      console.log('[TEST] KPIs:', kpis);

      await new Promise(resolve => setTimeout(resolve, 1000));

      // ============================================
      // STEP 7: Évaluer Go/No-Go
      // ============================================
      setCurrentStep(6);
      updateStep(6, 'running');
      const gonogoStart = Date.now();

      const goNoGoStatus = finalRun.final_status;
      const criteria = finalRun.go_no_go_criteria || [];
      const passedCriteria = criteria.filter((c: any) => c.passed).length;
      const totalCriteria = criteria.length;

      const gonogoDuration = Date.now() - gonogoStart;
      
      if (goNoGoStatus === 'PASS') {
        updateStep(6, 'success', `✅ PASS (${passedCriteria}/${totalCriteria} critères validés)`, gonogoDuration);
      } else if (goNoGoStatus === 'WARN') {
        updateStep(6, 'success', `⚠️ WARN (${passedCriteria}/${totalCriteria} critères validés)`, gonogoDuration);
      } else {
        updateStep(6, 'error', `❌ FAIL (${passedCriteria}/${totalCriteria} critères validés)`, gonogoDuration);
      }

      console.log('[TEST] Go/No-Go:', goNoGoStatus, criteria);

      // Store final results
      setTestResults({
        run_id: pilotData.run_id,
        final_status: goNoGoStatus,
        kpis,
        criteria,
        channel_validation: finalRun.report_json?.results_detail || [],
        total_duration: Date.now() - freezeStart,
        frozen_configs: {
          dict: freezeData.results.dict,
          rules: freezeData.results.rules,
          sanitization: freezeData.results.sanitization
        }
      });

      toast({
        title: "✅ Test complet réussi",
        description: `Pilote terminé avec status ${goNoGoStatus}`,
      });

    } catch (error: any) {
      console.error('[TEST] Workflow error:', error);
      updateStep(currentStep, 'error', error.message);
      toast({
        title: "❌ Erreur de test",
        description: error.message,
        variant: "destructive"
      });
    } finally {
      setRunning(false);
    }
  };

  const getStepIcon = (status: TestStep['status']) => {
    if (status === 'success') return <CheckCircle2 className="h-5 w-5 text-green-500" />;
    if (status === 'error') return <XCircle className="h-5 w-5 text-red-500" />;
    if (status === 'running') return <Loader2 className="h-5 w-5 text-blue-500 animate-spin" />;
    return <div className="h-5 w-5 rounded-full border-2 border-muted" />;
  };

  const totalSteps = steps.length;
  const completedSteps = steps.filter(s => s.status === 'success' || s.status === 'error').length;
  const progress = (completedSteps / totalSteps) * 100;

  return (
    <div className="min-h-screen bg-gradient-to-b from-secondary to-background p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        
        {/* Header */}
        <div className="flex items-center gap-4">
          <Activity className="h-10 w-10 text-primary" />
          <div>
            <h1 className="text-3xl font-bold">🧪 Test Workflow Pilote Shadow</h1>
            <p className="text-muted-foreground">
              Validation E2E complète: freeze configs → upload batch → pilote → KPIs → Go/No-Go
            </p>
          </div>
        </div>

        {/* Progress */}
        <Card>
          <CardHeader>
            <CardTitle>Progression globale</CardTitle>
            <CardDescription>
              {completedSteps} / {totalSteps} étapes • {progress.toFixed(0)}%
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Progress value={progress} className="h-3" />
          </CardContent>
        </Card>

        {/* Steps */}
        <Card>
          <CardHeader>
            <CardTitle>Étapes du test</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {steps.map((step, idx) => (
                <div
                  key={step.id}
                  className={`p-4 border rounded-lg transition-all ${
                    step.status === 'running' ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/20' :
                    step.status === 'success' ? 'border-green-500 bg-green-50/50 dark:bg-green-950/20' :
                    step.status === 'error' ? 'border-red-500 bg-red-50/50 dark:bg-red-950/20' :
                    'border-muted'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3 flex-1">
                      {getStepIcon(step.status)}
                      <div className="flex-1">
                        <p className="font-medium">{step.name}</p>
                        {step.message && (
                          <p className="text-sm text-muted-foreground mt-1">{step.message}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {step.duration && (
                        <Badge variant="outline">{(step.duration / 1000).toFixed(1)}s</Badge>
                      )}
                      {step.status === 'success' && <Badge className="bg-green-500">✓</Badge>}
                      {step.status === 'error' && <Badge variant="destructive">✗</Badge>}
                      {step.status === 'running' && (
                        <Badge variant="secondary">
                          <Loader2 className="h-3 w-3 animate-spin" />
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Action */}
        <Button
          onClick={runWorkflow}
          disabled={running}
          size="lg"
          className="w-full"
        >
          {running ? (
            <>
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              Test en cours...
            </>
          ) : (
            <>
              <PlayCircle className="mr-2 h-5 w-5" />
              Lancer test workflow complet
            </>
          )}
        </Button>

        {/* Results */}
        {testResults && (
          <Card>
            <CardHeader>
              <CardTitle>Résultats du test</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-muted-foreground">Run ID</p>
                  <p className="font-mono text-sm">{testResults.run_id}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Status final</p>
                  <div className="mt-1">
                    {testResults.final_status === 'PASS' && (
                      <Badge className="bg-green-500">✅ PASS</Badge>
                    )}
                    {testResults.final_status === 'WARN' && (
                      <Badge className="bg-orange-500">⚠️ WARN</Badge>
                    )}
                    {testResults.final_status === 'FAIL' && (
                      <Badge variant="destructive">❌ FAIL</Badge>
                    )}
                  </div>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Durée totale</p>
                  <p className="font-medium">{(testResults.total_duration / 1000).toFixed(1)}s</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Pass Rate</p>
                  <p className="font-medium">{((testResults.kpis.pass_rate || 0) * 100).toFixed(0)}%</p>
                </div>
              </div>

              <Alert>
                <FileText className="h-4 w-4" />
                <AlertTitle>Configs figées utilisées</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc list-inside text-sm mt-2">
                    <li>DICT_v1.0: {testResults.frozen_configs.dict.status} 
                      {testResults.frozen_configs.dict.total_tests && ` (${testResults.frozen_configs.dict.total_tests} tests)`}
                    </li>
                    <li>RULES_v1.0: {testResults.frozen_configs.rules.status}
                      {testResults.frozen_configs.rules.total_rules && ` (${testResults.frozen_configs.rules.total_rules} rules)`}
                    </li>
                    <li>SANITIZATION_v1.0: {testResults.frozen_configs.sanitization.status}
                      {testResults.frozen_configs.sanitization.total_patterns && ` (${testResults.frozen_configs.sanitization.total_patterns} patterns)`}
                    </li>
                  </ul>
                </AlertDescription>
              </Alert>

              {/* Channel Validation Details */}
              {testResults.channel_validation && testResults.channel_validation.length > 0 && (
                <Alert>
                  <Activity className="h-4 w-4" />
                  <AlertTitle>Validation par canal</AlertTitle>
                  <AlertDescription>
                    <div className="space-y-4 mt-4">
                      {testResults.channel_validation.map((channel: any, idx: number) => {
                        const hasTests = channel.nb_tests > 0;
                        const hasConsignes = channel.nb_consignes > 0;
                        const hasUrgency = channel.urgence_niveau && channel.urgence_niveau !== 'U0';
                        const hasConfidence = channel.confidence > 0;
                        const validLatency = channel.latency_ms < 15000;
                        
                        const validationsPassed = [
                          hasTests,
                          hasConsignes,
                          hasUrgency,
                          hasConfidence,
                          validLatency
                        ].filter(Boolean).length;
                        
                        const totalValidations = 5;
                        const passRate = (validationsPassed / totalValidations) * 100;

                        return (
                          <div key={idx} className="border rounded-lg p-4 space-y-3">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                {channel.source === 'camera' && <Activity className="h-4 w-4" />}
                                {channel.source === 'upload' && <Upload className="h-4 w-4" />}
                                {channel.source === 'email' && <FileText className="h-4 w-4" />}
                                {channel.source === 'whatsapp' && <FileText className="h-4 w-4" />}
                                <span className="font-semibold capitalize">{channel.source}</span>
                              </div>
                              <Badge 
                                variant={passRate === 100 ? "default" : passRate >= 60 ? "secondary" : "destructive"}
                              >
                                {validationsPassed}/{totalValidations} validations
                              </Badge>
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-sm">
                              <div className="flex items-center gap-2">
                                {hasTests ? (
                                  <CheckCircle2 className="h-3 w-3 text-green-500" />
                                ) : (
                                  <XCircle className="h-3 w-3 text-red-500" />
                                )}
                                <span className={hasTests ? "text-foreground" : "text-muted-foreground"}>
                                  Tests extraits: {channel.nb_tests}
                                </span>
                              </div>

                              <div className="flex items-center gap-2">
                                {hasConsignes ? (
                                  <CheckCircle2 className="h-3 w-3 text-green-500" />
                                ) : (
                                  <XCircle className="h-3 w-3 text-red-500" />
                                )}
                                <span className={hasConsignes ? "text-foreground" : "text-muted-foreground"}>
                                  Consignes: {channel.nb_consignes}
                                </span>
                              </div>

                              <div className="flex items-center gap-2">
                                {hasUrgency ? (
                                  <CheckCircle2 className="h-3 w-3 text-green-500" />
                                ) : (
                                  <XCircle className="h-3 w-3 text-red-500" />
                                )}
                                <span className={hasUrgency ? "text-foreground" : "text-muted-foreground"}>
                                  Urgence: {channel.urgence_niveau || 'U0'}
                                </span>
                              </div>

                              <div className="flex items-center gap-2">
                                {hasConfidence ? (
                                  <CheckCircle2 className="h-3 w-3 text-green-500" />
                                ) : (
                                  <XCircle className="h-3 w-3 text-red-500" />
                                )}
                                <span className={hasConfidence ? "text-foreground" : "text-muted-foreground"}>
                                  Confiance: {(channel.confidence * 100).toFixed(0)}%
                                </span>
                              </div>

                              <div className="flex items-center gap-2">
                                {validLatency ? (
                                  <CheckCircle2 className="h-3 w-3 text-green-500" />
                                ) : (
                                  <XCircle className="h-3 w-3 text-red-500" />
                                )}
                                <span className={validLatency ? "text-foreground" : "text-muted-foreground"}>
                                  Latence: {channel.latency_ms}ms
                                </span>
                              </div>

                              <div className="flex items-center gap-2">
                                <Badge variant="outline" className="text-xs">
                                  {channel.status || 'UNKNOWN'}
                                </Badge>
                              </div>
                            </div>

                            {/* Show extracted tests if available */}
                            {channel.tests_extracted && channel.tests_extracted.length > 0 && (
                              <div className="text-xs text-muted-foreground border-t pt-2 mt-2">
                                <span className="font-medium">Tests détectés:</span>{' '}
                                {channel.tests_extracted.map((t: any) => t.test_key || t).join(', ')}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </AlertDescription>
                </Alert>
              )}

              {/* Go/No-Go Criteria Details */}
              {testResults.criteria && testResults.criteria.length > 0 && (
                <Alert>
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle>Critères Go/No-Go</AlertTitle>
                  <AlertDescription>
                    <div className="space-y-2 mt-2">
                      {testResults.criteria.map((c: any, idx: number) => (
                        <div key={idx} className="flex items-center justify-between text-sm">
                          <span className="font-medium">{c.name}</span>
                          <div className="flex items-center gap-2">
                            <span className="text-muted-foreground">
                              {c.actual_value} / {c.required_value}
                            </span>
                            {c.passed ? (
                              <CheckCircle2 className="h-4 w-4 text-green-500" />
                            ) : (
                              <XCircle className="h-4 w-4 text-red-500" />
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </AlertDescription>
                </Alert>
              )}

              {pilotRunId && (
                <Alert>
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle>Voir les détails</AlertTitle>
                  <AlertDescription>
                    <a 
                      href={`/pilot-shadow?run=${pilotRunId}`}
                      className="text-primary hover:underline"
                    >
                      Ouvrir le run dans Pilote Shadow →
                    </a>
                  </AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>
        )}

        {/* Info */}
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>ℹ️ À propos du test</AlertTitle>
          <AlertDescription>
            <ul className="list-disc list-inside space-y-1 text-sm mt-2">
              <li>Ce test valide le workflow complet du pilote shadow en conditions réelles</li>
              <li>4 documents de test sont générés automatiquement (1 par canal)</li>
              <li>Le test utilise MOCK_OCR et NOTIF_DRY_RUN (aucun coût)</li>
              <li>La durée totale attendue est ~30-60 secondes</li>
              <li>Les configs sont figées avec force=true (écrase les versions existantes)</li>
            </ul>
          </AlertDescription>
        </Alert>
      </div>
    </div>
  );
}
