import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useE2ETests, E2EReport } from '@/hooks/useE2ETests';
import { Loader2, PlayCircle, Download, CheckCircle2, XCircle, AlertCircle, Camera, Upload, Mail, MessageSquare } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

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

export default function TestRunnerE2E() {
  const { loading, error, report, runTests, fetchHistory } = useE2ETests();
  const [history, setHistory] = useState<any[]>([]);
  const { toast } = useToast();

  useEffect(() => {
    loadHistory();
  }, []);

  const loadHistory = async () => {
    try {
      const data = await fetchHistory(10);
      setHistory(data || []);
    } catch (err) {
      console.error('Error loading history:', err);
    }
  };

  const handleRunTests = async () => {
    try {
      await runTests();
      await loadHistory();
      toast({
        title: 'Tests terminés',
        description: `Statut: ${report?.status || 'UNKNOWN'}`,
      });
    } catch (err: any) {
      toast({
        title: 'Erreur',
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
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Test Runner E2E (4 canaux)</h1>
          <p className="text-muted-foreground mt-1">
            Tests automatisés sur Caméra, Upload, Email et WhatsApp
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={handleRunTests} disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="animate-spin mr-2 h-4 w-4" />
                En cours...
              </>
            ) : (
              <>
                <PlayCircle className="mr-2 h-4 w-4" />
                Lancer Tests
              </>
            )}
          </Button>
          {report && (
            <Button variant="outline" onClick={exportReport}>
              <Download className="mr-2 h-4 w-4" />
              Exporter JSON
            </Button>
          )}
        </div>
      </div>

      {error && (
        <Card className="p-4 border-destructive">
          <div className="flex items-center gap-2 text-destructive">
            <XCircle className="h-5 w-5" />
            <span className="font-medium">Erreur: {error}</span>
          </div>
        </Card>
      )}

      {report && (
        <>
          {/* Global Status Card */}
          <Card className="p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <h2 className="text-xl font-semibold">Rapport Global</h2>
                <Badge variant={getStatusColor(report.status)}>
                  {report.status}
                </Badge>
              </div>
              <div className="text-sm text-muted-foreground">
                Run ID: {report.run_id}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-6 mb-6">
              <div>
                <div className="text-3xl font-bold">{report.metrics.pass_rate}</div>
                <div className="text-sm text-muted-foreground">Pass Rate</div>
              </div>
              <div>
                <div className="text-3xl font-bold">{report.metrics.latency_p95_ms}ms</div>
                <div className="text-sm text-muted-foreground">Latence P95</div>
              </div>
              <div>
                <div className="text-3xl font-bold">
                  {(report.metrics.avg_confidence * 100).toFixed(1)}%
                </div>
                <div className="text-sm text-muted-foreground">Confiance moyenne</div>
              </div>
            </div>

            <div className="space-y-2 border-t pt-4">
              <h3 className="font-medium mb-2">Contrôles de conformité</h3>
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
          </Card>

          {/* Test Cases Table */}
          <Card>
            <div className="p-6">
              <h2 className="text-xl font-semibold mb-4">Détails des tests</h2>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Canal</TableHead>
                    <TableHead>Doc ID</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead>Latence</TableHead>
                    <TableHead>Confiance</TableHead>
                    <TableHead>Urgence</TableHead>
                    <TableHead>Consignes</TableHead>
                    <TableHead>Notif</TableHead>
                    <TableHead>Checks</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.cases.map((testCase) => {
                    const SourceIcon = sourceIcons[testCase.source];
                    return (
                      <TableRow key={testCase.doc_id}>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <SourceIcon className="h-4 w-4" />
                            <span>{sourceLabels[testCase.source]}</span>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {testCase.doc_id}
                        </TableCell>
                        <TableCell>
                          <Badge variant={getCaseStatusColor(testCase.status)}>
                            {testCase.status}
                          </Badge>
                        </TableCell>
                        <TableCell>{testCase.latency_ms}ms</TableCell>
                        <TableCell>
                          {testCase.confidence 
                            ? `${(testCase.confidence * 100).toFixed(1)}%`
                            : 'N/A'}
                        </TableCell>
                        <TableCell>
                          {testCase.urgence ? (
                            <Badge variant="outline">{testCase.urgence}</Badge>
                          ) : 'N/A'}
                        </TableCell>
                        <TableCell>{testCase.consignes_count}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-xs">
                            {testCase.notify_status}
                          </Badge>
                        </TableCell>
                        <TableCell>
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
                          {testCase.errors.length > 0 && (
                            <div className="text-xs text-destructive mt-1">
                              {testCase.errors.join(', ')}
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </Card>

          {/* History */}
          {history.length > 0 && (
            <Card>
              <div className="p-6">
                <h2 className="text-xl font-semibold mb-4">Historique des tests</h2>
                <div className="space-y-2">
                  {history.map((item) => (
                    <div
                      key={item.report_id}
                      className="flex items-center justify-between p-3 border rounded-lg"
                    >
                      <div className="flex items-center gap-3">
                        <Badge variant={getStatusColor(item.status)}>
                          {item.status}
                        </Badge>
                        <span className="text-sm">
                          {new Date(item.created_at_utc).toLocaleString('fr-FR')}
                        </span>
                        <span className="text-sm text-muted-foreground">
                          {item.passed_checks}/{item.total_checks} passés
                        </span>
                      </div>
                      <div className="text-sm font-medium">
                        Score: {item.score.toFixed(0)}%
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
