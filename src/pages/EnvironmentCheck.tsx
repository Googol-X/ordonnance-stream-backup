import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { CheckCircle2, XCircle, AlertTriangle, PlayCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";

interface SecretCheck {
  key: string;
  critical: boolean;
  service: string;
  status: 'PRESENT' | 'MISSING' | 'INVALID_FORMAT';
  format?: string;
  length?: number;
}

interface ToggleCheck {
  key: string;
  value?: string;
  source: string;
  status: 'PRESENT' | 'CREATED' | 'MISSING';
  defaultValue?: string;
}

interface EnvironmentReport {
  status: string;
  timestamp: string;
  environment: string;
  summary: {
    total_checks: number;
    present: number;
    missing: number;
    created: number;
    invalid: number;
  };
  secrets: SecretCheck[];
  toggles: ToggleCheck[];
  missing_critical: string[];
  actions_performed: string[];
  recommendations: string[];
}

export default function EnvironmentCheck() {
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<EnvironmentReport | null>(null);
  const [readyForE2E, setReadyForE2E] = useState(false);
  const [testOcrLoading, setTestOcrLoading] = useState(false);
  const [testOcrResult, setTestOcrResult] = useState<any>(null);
  const [docId, setDocId] = useState("");

  const runCheck = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('check-environment-e2e');

      if (error) throw error;

      if (data.success) {
        setReport(data.data.detailed_report);
        setReadyForE2E(data.data.overall.ready_for_e2e);
        
        if (data.data.overall.ready_for_e2e) {
          toast.success('Vérification réussie', {
            description: 'Environnement prêt pour les tests E2E',
          });
        } else {
          toast.warning('Configuration incomplète', {
            description: `${data.data.detailed_report.missing_critical.length} variable(s) critique(s) manquante(s)`,
          });
        }
      } else {
        throw new Error(data.error);
      }
    } catch (error: any) {
      console.error('Error running environment check:', error);
      toast.error('Erreur lors de la vérification', {
        description: error.message,
      });
    } finally {
      setLoading(false);
    }
  };

  const runOcrTest = async () => {
    if (!docId.trim()) {
      toast.error('Document ID requis', {
        description: 'Veuillez fournir un doc_id valide pour le test',
      });
      return;
    }

    setTestOcrLoading(true);
    setTestOcrResult(null);
    
    try {
      const { data, error } = await supabase.functions.invoke('test-ocr-real', {
        body: { doc_id: docId.trim() }
      });

      if (error) throw error;

      if (data.success) {
        setTestOcrResult(data);
        toast.success('Test OCR réussi', {
          description: data.summary,
        });
      } else {
        throw new Error(data.error);
      }
    } catch (error: any) {
      console.error('Error running OCR test:', error);
      toast.error('Erreur lors du test OCR', {
        description: error.message,
      });
    } finally {
      setTestOcrLoading(false);
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'PRESENT':
        return <CheckCircle2 className="h-4 w-4 text-green-500" />;
      case 'CREATED':
        return <CheckCircle2 className="h-4 w-4 text-blue-500" />;
      case 'MISSING':
        return <XCircle className="h-4 w-4 text-red-500" />;
      case 'INVALID_FORMAT':
        return <AlertTriangle className="h-4 w-4 text-orange-500" />;
      default:
        return null;
    }
  };

  const getStatusBadge = (status: string, critical?: boolean) => {
    const variants: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
      PRESENT: "default",
      CREATED: "secondary",
      MISSING: critical ? "destructive" : "outline",
      INVALID_FORMAT: "destructive",
    };

    return (
      <Badge variant={variants[status] || "outline"} className="ml-2">
        {status === 'CREATED' ? 'AUTO-CREATED' : status}
      </Badge>
    );
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Vérification d'environnement E2E</h1>
          <p className="text-muted-foreground mt-2">
            Vérifie les secrets et variables nécessaires pour les tests patients
          </p>
        </div>
        <Button onClick={runCheck} disabled={loading} size="lg">
          {loading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Vérification...
            </>
          ) : (
            <>
              <PlayCircle className="mr-2 h-4 w-4" />
              Lancer la vérification
            </>
          )}
        </Button>
      </div>

      {report && (
        <>
          {/* Status global */}
          <Alert className={report.status.includes('Passed') ? 'border-green-500' : 'border-orange-500'}>
            <AlertDescription className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {report.status.includes('Passed') ? (
                  <CheckCircle2 className="h-5 w-5 text-green-500" />
                ) : (
                  <AlertTriangle className="h-5 w-5 text-orange-500" />
                )}
                <span className="font-semibold text-lg">{report.status}</span>
              </div>
              <span className="text-sm text-muted-foreground">
                Environnement: {report.environment} | {new Date(report.timestamp).toLocaleString('fr-FR')}
              </span>
            </AlertDescription>
          </Alert>

          {/* Indicateur Ready for E2E */}
          <Alert className={readyForE2E ? 'border-green-500 bg-green-50' : 'border-orange-500 bg-orange-50'}>
            <AlertDescription className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {readyForE2E ? (
                  <>
                    <CheckCircle2 className="h-6 w-6 text-green-600" />
                    <div>
                      <div className="font-bold text-lg text-green-700">
                        ✅ Environnement prêt pour le test E2E patient
                      </div>
                      <div className="text-sm text-green-600 mt-1">
                        Toutes les variables critiques sont configurées correctement
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-6 w-6 text-orange-600" />
                    <div>
                      <div className="font-bold text-lg text-orange-700">
                        ⚠️ Configuration incomplète
                      </div>
                      <div className="text-sm text-orange-600 mt-1">
                        Certaines variables critiques sont manquantes ou invalides
                      </div>
                    </div>
                  </>
                )}
              </div>
            </AlertDescription>
          </Alert>

          {/* Summary */}
          <div className="grid gap-4 md:grid-cols-5">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Total</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{report.summary.total_checks}</div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-green-600">Présents</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-green-600">{report.summary.present}</div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-blue-600">Créés</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-blue-600">{report.summary.created}</div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-red-600">Manquants</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-red-600">{report.summary.missing}</div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-orange-600">Invalides</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-orange-600">{report.summary.invalid}</div>
              </CardContent>
            </Card>
          </div>

          {/* Services externes (Secrets) */}
          <Card>
            <CardHeader>
              <CardTitle>Services externes</CardTitle>
              <CardDescription>Secrets requis pour OCR, Email, SMS/WhatsApp</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {report.secrets.map((secret) => (
                  <div key={secret.key} className="flex items-center justify-between p-3 border rounded-lg">
                    <div className="flex items-center gap-3">
                      {getStatusIcon(secret.status)}
                      <div>
                        <div className="font-mono text-sm font-medium">{secret.key}</div>
                        <div className="text-xs text-muted-foreground">
                          {secret.service}
                          {secret.length && secret.status === 'PRESENT' && (
                            <span className="ml-2">• {secret.length} caractères</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {secret.critical && (
                        <Badge variant="destructive" className="text-xs">CRITIQUE</Badge>
                      )}
                      {getStatusBadge(secret.status, secret.critical)}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Toggles fonctionnels */}
          <Card>
            <CardHeader>
              <CardTitle>Toggles fonctionnels</CardTitle>
              <CardDescription>Variables de configuration système</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {report.toggles.map((toggle) => (
                  <div key={toggle.key} className="flex items-center justify-between p-3 border rounded-lg">
                    <div className="flex items-center gap-3">
                      {getStatusIcon(toggle.status)}
                      <div>
                        <div className="font-mono text-sm font-medium">{toggle.key}</div>
                        <div className="text-xs text-muted-foreground">
                          Valeur: <span className="font-semibold">{toggle.value || toggle.defaultValue || 'N/A'}</span>
                          <span className="ml-2">• Source: {toggle.source}</span>
                        </div>
                      </div>
                    </div>
                    {getStatusBadge(toggle.status)}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Actions effectuées */}
          {report.actions_performed.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Actions effectuées</CardTitle>
                <CardDescription>Variables créées automatiquement</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {report.actions_performed.map((action, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-blue-500 mt-0.5 flex-shrink-0" />
                      <span className="text-sm">{action}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {/* Recommandations */}
          <Card>
            <CardHeader>
              <CardTitle>Recommandations</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2">
                {report.recommendations.map((rec, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    {rec.includes('✅') && <CheckCircle2 className="h-4 w-4 text-green-500 mt-0.5 flex-shrink-0" />}
                    {rec.includes('⚠️') && <AlertTriangle className="h-4 w-4 text-orange-500 mt-0.5 flex-shrink-0" />}
                    {rec.includes('ℹ️') && <AlertTriangle className="h-4 w-4 text-blue-500 mt-0.5 flex-shrink-0" />}
                    {rec.includes('🚀') && <CheckCircle2 className="h-4 w-4 text-green-500 mt-0.5 flex-shrink-0" />}
                    <span className="text-sm">{rec.replace(/[✅⚠️ℹ️🚀]/g, '').trim()}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          {/* Section Test OCR - Visible uniquement si ready_for_e2e = true */}
          {readyForE2E && (
            <Card className="border-green-500 border-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <PlayCircle className="h-5 w-5 text-green-600" />
                  Test Patient OCR Réel
                </CardTitle>
                <CardDescription>
                  Lancez un test E2E complet avec un document patient existant
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Input pour doc_id */}
                <div className="flex gap-3">
                  <div className="flex-1">
                    <label className="text-sm font-medium mb-2 block">
                      Document ID (doc_id)
                    </label>
                    <input
                      type="text"
                      value={docId}
                      onChange={(e) => setDocId(e.target.value)}
                      placeholder="Exemple: DOC_123456"
                      className="w-full px-3 py-2 border rounded-md"
                      disabled={testOcrLoading}
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      Fournir un doc_id existant avec storage_uri valide dans la table ingestions
                    </p>
                  </div>
                </div>

                {/* Bouton de lancement */}
                <Button 
                  onClick={runOcrTest} 
                  disabled={testOcrLoading || !docId.trim()}
                  size="lg"
                  className="w-full bg-green-600 hover:bg-green-700"
                >
                  {testOcrLoading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Test en cours...
                    </>
                  ) : (
                    <>
                      <PlayCircle className="mr-2 h-4 w-4" />
                      Démarrer le test patient OCR réel
                    </>
                  )}
                </Button>

                {/* Affichage des résultats */}
                {testOcrResult && (
                  <div className="mt-4 space-y-3">
                    <Alert className={testOcrResult.test_result.validation.confidence_check.passed ? 'border-green-500' : 'border-orange-500'}>
                      <AlertDescription>
                        <div className="font-semibold text-lg mb-2">
                          {testOcrResult.summary}
                        </div>
                      </AlertDescription>
                    </Alert>

                    <div className="grid grid-cols-2 gap-3">
                      <Card>
                        <CardHeader className="pb-2">
                          <CardTitle className="text-sm">Temps d'exécution</CardTitle>
                        </CardHeader>
                        <CardContent>
                          <div className="text-2xl font-bold">
                            {testOcrResult.test_result.runtime_ms}ms
                          </div>
                        </CardContent>
                      </Card>

                      <Card>
                        <CardHeader className="pb-2">
                          <CardTitle className="text-sm">Confiance OCR</CardTitle>
                        </CardHeader>
                        <CardContent>
                          <div className="text-2xl font-bold">
                            {(testOcrResult.test_result.ocr_payload.confidence * 100).toFixed(1)}%
                          </div>
                        </CardContent>
                      </Card>

                      <Card>
                        <CardHeader className="pb-2">
                          <CardTitle className="text-sm">Texte extrait</CardTitle>
                        </CardHeader>
                        <CardContent>
                          <div className="text-2xl font-bold">
                            {testOcrResult.test_result.ocr_payload.text_length} chars
                          </div>
                        </CardContent>
                      </Card>

                      <Card>
                        <CardHeader className="pb-2">
                          <CardTitle className="text-sm">Provider</CardTitle>
                        </CardHeader>
                        <CardContent>
                          <div className="text-lg font-semibold">
                            {testOcrResult.test_result.ocr_payload.provider}
                          </div>
                        </CardContent>
                      </Card>
                    </div>

                    {/* Config check */}
                    <Card>
                      <CardHeader>
                        <CardTitle className="text-sm">Configuration vérifiée</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className="space-y-1 text-sm">
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">GCP Project ID:</span>
                            <span className="font-mono">{testOcrResult.config_check.gcp_project_id}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Service Account:</span>
                            <span className="font-mono text-xs">{testOcrResult.config_check.service_account}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Mock OCR:</span>
                            <Badge variant={testOcrResult.config_check.mock_ocr_enabled ? "secondary" : "default"}>
                              {testOcrResult.config_check.mock_ocr_enabled ? "Enabled" : "Disabled"}
                            </Badge>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Dry Run:</span>
                            <Badge variant={testOcrResult.config_check.dry_run_enabled ? "secondary" : "default"}>
                              {testOcrResult.config_check.dry_run_enabled ? "Enabled" : "Disabled"}
                            </Badge>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}

      {!report && !loading && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <PlayCircle className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-muted-foreground">
              Cliquez sur "Lancer la vérification" pour analyser votre environnement
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
