import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useE2ETests, E2EReport } from '@/hooks/useE2ETests';
import { Loader2, PlayCircle, Download, CheckCircle2, XCircle, Camera, Upload, Mail, MessageSquare, ShieldAlert } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';

const sourceIcons = {
  camera: Camera,
  manual_upload: Upload,
  email_inbox: Mail,
  whatsapp_mms: MessageSquare
};

const sourceLabels = {
  camera: 'Caméra',
  manual_upload: 'Upload',
  email_inbox: 'Email',
  whatsapp_mms: 'WhatsApp'
};

export default function E2ETestRunner() {
  const { loading, error, report, runTests } = useE2ETests();
  const { toast } = useToast();
  const [lastRunId, setLastRunId] = useState<string | null>(null);

  const handleRunTests = async (piiTest: boolean = false) => {
    try {
      const result = await runTests(piiTest) as E2EReport;
      
      // Persister dans validation_logs
      const { error: logError } = await supabase.from('validation_logs').insert({
        validation_type: piiTest ? 'e2e_x4_pii' : 'e2e_x4',
        status: result.status,
        validation_report: result as any
      });

      if (logError) {
        console.error('Erreur lors de la persistance du rapport:', logError);
      }

      setLastRunId(result.run_id);
      
      toast({
        title: `Tests E2E${piiTest ? ' avec PII' : ''} terminés`,
        description: `Statut global: ${result.status} | Pass rate: ${result.metrics.pass_rate}`,
        variant: result.status === 'PASS' ? 'default' : 'destructive'
      });
    } catch (err: any) {
      toast({
        title: 'Erreur lors des tests E2E',
        description: err.message,
        variant: 'destructive',
      });
    }
  };

  const exportReport = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `e2e-report-${report.run_id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'PASS':
        return 'default';
      case 'WARN':
        return 'secondary';
      case 'FAIL':
        return 'destructive';
      default:
        return 'outline';
    }
  };

  const getCaseStatusColor = (status: string) => {
    switch (status) {
      case 'DONE':
        return 'default';
      case 'REVIEW':
        return 'secondary';
      case 'FAILED':
        return 'destructive';
      default:
        return 'outline';
    }
  };

  return (
    <Card className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold">Validation E2E (4 canaux)</h2>
          <p className="text-sm text-muted-foreground">
            Tests automatisés sur Caméra, Upload, Email et WhatsApp
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => handleRunTests(false)} disabled={loading} size="lg">
            {loading ? (
              <>
                <Loader2 className="animate-spin mr-2 h-5 w-5" />
                Exécution en cours...
              </>
            ) : (
              <>
                <PlayCircle className="mr-2 h-5 w-5" />
                Exécuter E2E
              </>
            )}
          </Button>
          <Button 
            onClick={() => handleRunTests(true)} 
            disabled={loading} 
            size="lg"
            variant="outline"
          >
            {loading ? (
              <>
                <Loader2 className="animate-spin mr-2 h-5 w-5" />
                Test PII...
              </>
            ) : (
              <>
                <ShieldAlert className="mr-2 h-5 w-5" />
                Test avec PII
              </>
            )}
          </Button>
          {report && (
            <Button variant="outline" onClick={exportReport} size="lg">
              <Download className="mr-2 h-5 w-5" />
              Exporter JSON
            </Button>
          )}
        </div>
      </div>

      {error && (
        <Card className="p-4 border-destructive mb-6">
          <div className="flex items-center gap-2 text-destructive">
            <XCircle className="h-5 w-5" />
            <span className="font-medium">Erreur: {error}</span>
          </div>
        </Card>
      )}

      {report && (
        <>
          {/* Global Status */}
          <div className="mb-6 p-4 border rounded-lg bg-card">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <h3 className="text-lg font-semibold">Statut Global</h3>
                <Badge variant={getStatusColor(report.status)} className="text-base px-3 py-1">
                  {report.status}
                </Badge>
              </div>
              <div className="text-sm text-muted-foreground">
                Run ID: {report.run_id}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-6">
              <div className="text-center">
                <div className="text-3xl font-bold text-primary">{report.metrics.pass_rate}</div>
                <div className="text-sm text-muted-foreground">Pass Rate</div>
              </div>
              <div className="text-center">
                <div className="text-3xl font-bold text-primary">{report.metrics.latency_p95_ms}ms</div>
                <div className="text-sm text-muted-foreground">Latence P95</div>
              </div>
              <div className="text-center">
                <div className="text-3xl font-bold text-primary">
                  {(report.metrics.avg_confidence * 100).toFixed(1)}%
                </div>
                <div className="text-sm text-muted-foreground">Confiance moyenne</div>
              </div>
            </div>

            <div className="mt-4 pt-4 border-t space-y-2">
              <div className="flex items-center gap-2">
                {report.policy_checks.no_pii_in_logs ? (
                  <CheckCircle2 className="h-5 w-5 text-green-600" />
                ) : (
                  <XCircle className="h-5 w-5 text-destructive" />
                )}
                <span className="text-sm">Aucune PII en clair dans les logs</span>
              </div>
              <div className="flex items-center gap-2">
                {report.policy_checks.dry_run_respected ? (
                  <CheckCircle2 className="h-5 w-5 text-green-600" />
                ) : (
                  <XCircle className="h-5 w-5 text-destructive" />
                )}
                <span className="text-sm">DRY_RUN respecté</span>
              </div>
            </div>
          </div>

          {/* Test Cases Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {report.cases.map((testCase) => {
              const SourceIcon = sourceIcons[testCase.source] || Camera;
              
              return (
                <Card key={testCase.doc_id} className="p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <SourceIcon className="h-5 w-5 text-primary" />
                      <span className="font-semibold">{sourceLabels[testCase.source] || testCase.source}</span>
                    </div>
                    <Badge variant={getCaseStatusColor(testCase.status)}>
                      {testCase.status}
                    </Badge>
                  </div>

                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Confiance:</span>
                      <span className="font-medium">
                        {testCase.confidence ? `${(testCase.confidence * 100).toFixed(1)}%` : 'N/A'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Consignes:</span>
                      <span className="font-medium">{testCase.consignes_count}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Latence:</span>
                      <span className="font-medium">{testCase.latency_ms}ms</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Urgence:</span>
                      <span className="font-medium">{testCase.urgence || 'N/A'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Notif:</span>
                      <Badge variant="outline" className="text-xs">
                        {testCase.notify_status}
                      </Badge>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">Checks:</span>
                      <div className="flex gap-1">
                        {testCase.checks.latency_ok ? (
                          <CheckCircle2 className="h-4 w-4 text-green-600" />
                        ) : (
                          <XCircle className="h-4 w-4 text-destructive" />
                        )}
                        {testCase.checks.confidence_ok ? (
                          <CheckCircle2 className="h-4 w-4 text-green-600" />
                        ) : (
                          <XCircle className="h-4 w-4 text-destructive" />
                        )}
                        {testCase.checks.message_ok ? (
                          <CheckCircle2 className="h-4 w-4 text-green-600" />
                        ) : (
                          <XCircle className="h-4 w-4 text-destructive" />
                        )}
                        {testCase.checks.consignes_ok ? (
                          <CheckCircle2 className="h-4 w-4 text-green-600" />
                        ) : (
                          <XCircle className="h-4 w-4 text-destructive" />
                        )}
                        {testCase.checks.no_pii_leak ? (
                          <CheckCircle2 className="h-4 w-4 text-green-600" />
                        ) : (
                          <XCircle className="h-4 w-4 text-destructive" />
                        )}
                      </div>
                    </div>
                    {testCase.errors.length > 0 && (
                      <div className="mt-2 text-xs text-destructive">
                        {testCase.errors.map((err, i) => (
                          <div key={i}>• {err}</div>
                        ))}
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {!report && !loading && (
        <div className="text-center py-12 text-muted-foreground">
          <PlayCircle className="h-16 w-16 mx-auto mb-4 opacity-50" />
          <p className="text-lg">Cliquez sur "Exécuter & Valider (E2E x4)" pour lancer les tests</p>
          <p className="text-sm mt-2">
            Les tests vont valider les 4 canaux d'ingestion: Caméra, Upload, Email et WhatsApp
          </p>
        </div>
      )}
    </Card>
  );
}
