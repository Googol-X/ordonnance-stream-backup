import { useState, useEffect, Suspense } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useE2ETests, E2EReport } from '@/hooks/useE2ETests';
import { Loader2, PlayCircle, Download, CheckCircle2, XCircle, Camera, Upload, Mail, MessageSquare, CheckCircle } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

// Safe component wrapper - fallback to div if component is undefined
function safe<T>(component: T): any {
  return component ?? ((props: any) => <div {...props} />);
}

// Sécuriser les composants UI
const SafeButton = safe(Button);
const SafeCard = safe(Card);
const SafeBadge = safe(Badge);
const SafeTable = safe(Table);
const SafeTableHeader = safe(TableHeader);
const SafeTableBody = safe(TableBody);
const SafeTableRow = safe(TableRow);
const SafeTableHead = safe(TableHead);
const SafeTableCell = safe(TableCell);

// Icons map with guaranteed fallback
const sourceIcons = {
  camera: Camera || (() => <span>📷</span>),
  manual_upload: Upload || (() => <span>📤</span>),
  email_inbox: Mail || (() => <span>📧</span>),
  whatsapp_mms: MessageSquare || (() => <span>💬</span>)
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
    <Suspense fallback={<div className="p-6">Chargement...</div>}>
      <div className="container mx-auto p-6 space-y-6">
        {/* Bandeau FREE MODE */}
        <Alert className="border-primary bg-primary/10">
          <CheckCircle className="h-5 w-5 text-primary" />
          <AlertDescription className="text-sm">
            <strong>FREE MODE (Mock OCR actif)</strong> — Aucun appel payant. Notifications en DRY RUN.
          </AlertDescription>
        </Alert>

        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold">Test Runner E2E (4 canaux)</h1>
            <p className="text-muted-foreground mt-1">
              Tests automatisés sur Caméra, Upload, Email et WhatsApp
            </p>
          </div>
          <div className="flex gap-2">
            <SafeButton onClick={handleRunTests} disabled={loading}>
              {loading ? (
                <>
                  {Loader2 ? <Loader2 className="animate-spin mr-2 h-4 w-4" /> : <span>⏳</span>}
                  En cours...
                </>
              ) : (
                <>
                  {PlayCircle ? <PlayCircle className="mr-2 h-4 w-4" /> : <span>▶️</span>}
                  Lancer Tests
                </>
              )}
            </SafeButton>
            {report && (
              <SafeButton variant="outline" onClick={exportReport}>
                {Download ? <Download className="mr-2 h-4 w-4" /> : <span>⬇️</span>}
                Exporter JSON
              </SafeButton>
            )}
          </div>
        </div>

        {error && (
          <SafeCard className="p-4 border-destructive">
            <div className="flex items-center gap-2 text-destructive">
              {XCircle ? <XCircle className="h-5 w-5" /> : <span>❌</span>}
              <span className="font-medium">Erreur: {error}</span>
            </div>
          </SafeCard>
        )}

        {report && (
          <>
            {/* Global Status Card */}
            <SafeCard className="p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <h2 className="text-xl font-semibold">Rapport Global</h2>
                  <SafeBadge variant={getStatusColor(report.status)}>
                    {report.status}
                  </SafeBadge>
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
                    CheckCircle2 ? <CheckCircle2 className="h-5 w-5 text-green-600" /> : <span>✅</span>
                  ) : (
                    XCircle ? <XCircle className="h-5 w-5 text-destructive" /> : <span>❌</span>
                  )}
                  <span className="text-sm">Aucune PII en clair dans les logs</span>
                </div>
                <div className="flex items-center gap-2">
                  {report.policy_checks.dry_run_respected ? (
                    CheckCircle2 ? <CheckCircle2 className="h-5 w-5 text-green-600" /> : <span>✅</span>
                  ) : (
                    XCircle ? <XCircle className="h-5 w-5 text-destructive" /> : <span>❌</span>
                  )}
                  <span className="text-sm">DRY_RUN respecté</span>
                </div>
              </div>

              {report.ocr_config && (
                <div className="space-y-2 border-t pt-4">
                  <h3 className="font-medium mb-2">Configuration OCR</h3>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">Provider:</span>
                      <SafeBadge variant="outline">{report.ocr_config.provider}</SafeBadge>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">Mode:</span>
                      <SafeBadge variant={report.ocr_config.mock_enabled ? "secondary" : "default"}>
                        {report.ocr_config.mock_enabled ? "MOCK" : "PRODUCTION"}
                      </SafeBadge>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">Langue:</span>
                      <span className="text-muted-foreground">{report.ocr_config.lang_hint}</span>
                    </div>
                    {report.ocr_config.gcp_project_id && (
                      <div className="flex items-center gap-2">
                        <span className="font-medium">GCP Project:</span>
                        <span className="text-muted-foreground text-xs font-mono">
                          {report.ocr_config.gcp_project_id}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </SafeCard>

            {/* Test Cases Table */}
            <SafeCard>
              <div className="p-6">
                <h2 className="text-xl font-semibold mb-4">Détails des tests</h2>
                <SafeTable>
                  <SafeTableHeader>
                    <SafeTableRow>
                      <SafeTableHead>Canal</SafeTableHead>
                      <SafeTableHead>Doc ID</SafeTableHead>
                      <SafeTableHead>Statut</SafeTableHead>
                      <SafeTableHead>Latence</SafeTableHead>
                      <SafeTableHead>Confiance</SafeTableHead>
                      <SafeTableHead>Urgence</SafeTableHead>
                      <SafeTableHead>Consignes</SafeTableHead>
                      <SafeTableHead>Notif</SafeTableHead>
                      <SafeTableHead>Checks</SafeTableHead>
                    </SafeTableRow>
                  </SafeTableHeader>
                  <SafeTableBody>
                    {report.cases.map((testCase) => {
                      // Sécuriser l'icône avec fallback garanti
                      const SourceIcon = sourceIcons[testCase.source] || Camera || (() => <span>📄</span>);
                      
                      return (
                        <SafeTableRow key={testCase.doc_id}>
                          <SafeTableCell>
                            <div className="flex items-center gap-2">
                              {typeof SourceIcon === 'function' ? (
                                <SourceIcon className="h-4 w-4" />
                              ) : (
                                <span>📄</span>
                              )}
                              <span>{sourceLabels[testCase.source] || testCase.source}</span>
                            </div>
                          </SafeTableCell>
                          <SafeTableCell className="font-mono text-xs">
                            {testCase.doc_id}
                          </SafeTableCell>
                          <SafeTableCell>
                            <SafeBadge variant={getCaseStatusColor(testCase.status)}>
                              {testCase.status}
                            </SafeBadge>
                          </SafeTableCell>
                          <SafeTableCell>{testCase.latency_ms}ms</SafeTableCell>
                          <SafeTableCell>
                            {testCase.confidence 
                              ? `${(testCase.confidence * 100).toFixed(1)}%`
                              : 'N/A'}
                          </SafeTableCell>
                          <SafeTableCell>
                            {testCase.urgence ? (
                              <SafeBadge variant="outline">{testCase.urgence}</SafeBadge>
                            ) : 'N/A'}
                          </SafeTableCell>
                          <SafeTableCell>{testCase.consignes_count}</SafeTableCell>
                          <SafeTableCell>
                            <SafeBadge variant="outline" className="text-xs">
                              {testCase.notify_status}
                            </SafeBadge>
                          </SafeTableCell>
                          <SafeTableCell>
                            <div className="flex gap-1">
                              {testCase.checks.latency_ok ? (
                                CheckCircle2 ? <CheckCircle2 className="h-4 w-4 text-green-600" /> : <span>✅</span>
                              ) : (
                                XCircle ? <XCircle className="h-4 w-4 text-destructive" /> : <span>❌</span>
                              )}
                              {testCase.checks.confidence_ok ? (
                                CheckCircle2 ? <CheckCircle2 className="h-4 w-4 text-green-600" /> : <span>✅</span>
                              ) : (
                                XCircle ? <XCircle className="h-4 w-4 text-destructive" /> : <span>❌</span>
                              )}
                              {testCase.checks.message_ok ? (
                                CheckCircle2 ? <CheckCircle2 className="h-4 w-4 text-green-600" /> : <span>✅</span>
                              ) : (
                                XCircle ? <XCircle className="h-4 w-4 text-destructive" /> : <span>❌</span>
                              )}
                              {testCase.checks.consignes_ok ? (
                                CheckCircle2 ? <CheckCircle2 className="h-4 w-4 text-green-600" /> : <span>✅</span>
                              ) : (
                                XCircle ? <XCircle className="h-4 w-4 text-destructive" /> : <span>❌</span>
                              )}
                              {testCase.checks.no_pii_leak ? (
                                CheckCircle2 ? <CheckCircle2 className="h-4 w-4 text-green-600" /> : <span>✅</span>
                              ) : (
                                XCircle ? <XCircle className="h-4 w-4 text-destructive" /> : <span>❌</span>
                              )}
                            </div>
                            {testCase.errors.length > 0 && (
                              <div className="text-xs text-destructive mt-1">
                                {testCase.errors.join(', ')}
                              </div>
                            )}
                          </SafeTableCell>
                        </SafeTableRow>
                      );
                    })}
                  </SafeTableBody>
                </SafeTable>
              </div>
            </SafeCard>

            {/* History */}
            {history.length > 0 && (
              <SafeCard>
                <div className="p-6">
                  <h2 className="text-xl font-semibold mb-4">Historique des tests</h2>
                  <div className="space-y-2">
                    {history.map((item) => (
                      <div
                        key={item.report_id}
                        className="flex items-center justify-between p-3 border rounded-lg"
                      >
                        <div className="flex items-center gap-3">
                          <SafeBadge variant={getStatusColor(item.status)}>
                            {item.status}
                          </SafeBadge>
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
              </SafeCard>
            )}
          </>
        )}
      </div>
    </Suspense>
  );
}
