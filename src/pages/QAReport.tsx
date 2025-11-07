import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Progress } from '@/components/ui/progress';
import { CheckCircle2, XCircle, AlertTriangle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

interface QABatchReport {
  report_id: string;
  batch_name: string;
  environment: string;
  total_docs: number;
  processed_docs: number;
  failed_docs: number;
  avg_latency_ms: number;
  avg_confidence: number;
  avg_tests_extracted: number;
  avg_consignes_count: number;
  pii_sanitized_pct: number;
  urgence_distribution: any;
  results_json: any;
  created_at_utc: string;
  finished_at_utc: string | null;
}

export default function QAReport() {
  const [reports, setReports] = useState<QABatchReport[]>([]);
  const [selectedReport, setSelectedReport] = useState<QABatchReport | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadReports();
  }, []);

  const loadReports = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('qa_batch_reports')
        .select('*')
        .order('created_at_utc', { ascending: false })
        .limit(10);

      if (error) throw error;
      setReports(data || []);
      if (data && data.length > 0) {
        setSelectedReport(data[0]);
      }
    } catch (err) {
      console.error('Error loading reports:', err);
    } finally {
      setLoading(false);
    }
  };

  const getGoPiloteStatus = (report: QABatchReport): { ready: boolean; checks: Record<string, boolean> } => {
    return {
      ready: 
        report.pii_sanitized_pct >= 100 &&
        report.avg_confidence >= 0.75 &&
        report.avg_tests_extracted >= 3 &&
        (report.processed_docs / report.total_docs) >= 0.95,
      checks: {
        pii_sanitized: report.pii_sanitized_pct >= 100,
        confidence: report.avg_confidence >= 0.75,
        tests_extraction: report.avg_tests_extracted >= 3,
        success_rate: (report.processed_docs / report.total_docs) >= 0.95,
      }
    };
  };

  if (loading) {
    return (
      <div className="container mx-auto p-6">
        <p>Chargement des rapports QA...</p>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Qualification Pré-Pilote (QA)</h1>
        <p className="text-muted-foreground mt-1">
          Rapports de qualification par lot pour validation PREPROD
        </p>
      </div>

      {reports.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <p className="text-muted-foreground">Aucun rapport de qualification disponible.</p>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Liste des rapports */}
          <Card>
            <CardHeader>
              <CardTitle>Historique des batches</CardTitle>
              <CardDescription>Cliquez sur un rapport pour voir le détail</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {reports.map((report) => {
                  const status = getGoPiloteStatus(report);
                  return (
                    <div
                      key={report.report_id}
                      onClick={() => setSelectedReport(report)}
                      className={`p-4 border rounded-lg cursor-pointer hover:bg-accent transition-colors ${
                        selectedReport?.report_id === report.report_id ? 'border-primary bg-accent' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          {status.ready ? (
                            <CheckCircle2 className="h-5 w-5 text-green-600" />
                          ) : (
                            <XCircle className="h-5 w-5 text-destructive" />
                          )}
                          <div>
                            <p className="font-medium">{report.batch_name}</p>
                            <p className="text-sm text-muted-foreground">
                              {new Date(report.created_at_utc).toLocaleString('fr-FR')}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant={report.environment === 'PREPROD' ? 'secondary' : 'destructive'}>
                            {report.environment}
                          </Badge>
                          <Badge variant={status.ready ? 'default' : 'outline'}>
                            {report.processed_docs}/{report.total_docs} docs
                          </Badge>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {/* Détail du rapport sélectionné */}
          {selectedReport && (
            <>
              {/* Checklist GO-PILOTE */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    Checklist GO-PILOTE
                    {getGoPiloteStatus(selectedReport).ready ? (
                      <Badge variant="default">✅ READY</Badge>
                    ) : (
                      <Badge variant="destructive">❌ NOT READY</Badge>
                    )}
                  </CardTitle>
                  <CardDescription>
                    Critères de validation pour déploiement pilote clinique
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {Object.entries(getGoPiloteStatus(selectedReport).checks).map(([key, passed]) => {
                      const labels: Record<string, string> = {
                        pii_sanitized: 'PII sanitized 100%',
                        confidence: 'Confiance moyenne ≥ 75%',
                        tests_extraction: 'Tests extraits ≥ 3',
                        success_rate: 'Taux de succès ≥ 95%',
                      };
                      return (
                        <div key={key} className="flex items-center gap-2">
                          {passed ? (
                            <CheckCircle2 className="h-5 w-5 text-green-600" />
                          ) : (
                            <XCircle className="h-5 w-5 text-destructive" />
                          )}
                          <span className={passed ? '' : 'text-destructive'}>{labels[key]}</span>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>

              {/* Métriques globales */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <Card>
                  <CardHeader className="pb-2">
                    <CardDescription>Latence moyenne</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <p className="text-2xl font-bold">{selectedReport.avg_latency_ms?.toFixed(0) || 0}ms</p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardDescription>Confiance moyenne</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <p className="text-2xl font-bold">
                      {((selectedReport.avg_confidence || 0) * 100).toFixed(1)}%
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardDescription>Tests extraits (moy)</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <p className="text-2xl font-bold">{selectedReport.avg_tests_extracted?.toFixed(1) || 0}</p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardDescription>PII Sanitized</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <p className="text-2xl font-bold">{selectedReport.pii_sanitized_pct?.toFixed(0) || 0}%</p>
                  </CardContent>
                </Card>
              </div>

              {/* Distribution urgences */}
              <Card>
                <CardHeader>
                  <CardTitle>Distribution des urgences</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {Object.entries(selectedReport.urgence_distribution || {}).map(([level, count]) => {
                      const countNum = Number(count);
                      return (
                        <div key={level} className="space-y-1">
                          <div className="flex justify-between text-sm">
                            <span>
                              <Badge variant={level === 'U1' ? 'destructive' : 'outline'}>{level}</Badge>
                            </span>
                            <span className="font-medium">{countNum} documents</span>
                          </div>
                          <Progress
                            value={(countNum / selectedReport.total_docs) * 100}
                            className="h-2"
                          />
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>

              {/* Détails des résultats */}
              <Card>
                <CardHeader>
                  <CardTitle>Détails par document ({selectedReport.results_json?.length || 0})</CardTitle>
                </CardHeader>
                <CardContent>
                  {selectedReport.results_json && selectedReport.results_json.length > 0 ? (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Doc ID</TableHead>
                          <TableHead>Statut</TableHead>
                          <TableHead>Confiance</TableHead>
                          <TableHead>Tests</TableHead>
                          <TableHead>Urgence</TableHead>
                          <TableHead>Latence</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {selectedReport.results_json.slice(0, 20).map((result: any, idx: number) => (
                          <TableRow key={idx}>
                            <TableCell className="font-mono text-xs">{result.doc_id}</TableCell>
                            <TableCell>
                              <Badge variant={result.status === 'DONE' ? 'default' : 'destructive'}>
                                {result.status}
                              </Badge>
                            </TableCell>
                            <TableCell>{((result.confidence || 0) * 100).toFixed(1)}%</TableCell>
                            <TableCell>{result.tests_count || 0}</TableCell>
                            <TableCell>
                              <Badge variant="outline">{result.urgence_niveau || 'N/A'}</Badge>
                            </TableCell>
                            <TableCell>{result.latency_ms || 0}ms</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  ) : (
                    <p className="text-muted-foreground">Aucun détail disponible</p>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </>
      )}
    </div>
  );
}
