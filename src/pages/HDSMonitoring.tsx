import { Button } from "@/components/ui/button";
import { HDSMetricsCard } from "@/components/hds/HDSMetricsCard";
import { AuditHistoryChart } from "@/components/hds/AuditHistoryChart";
import { ActiveAlertsList } from "@/components/hds/ActiveAlertsList";
import { AuditHistoryTable } from "@/components/hds/AuditHistoryTable";
import { HDSExportControls } from "@/components/hds/HDSExportControls";
import { HDSQuarterlyStatus } from "@/components/hds/HDSQuarterlyStatus";
import { HDSSummaryWidget } from "@/components/hds/HDSSummaryWidget";
import { useHDSMonitoring } from "@/hooks/useHDSMonitoring";
import { useOCRCostSummary } from "@/hooks/useOCRCostSummary";
import { RefreshCw, Shield, FileCheck, DollarSign } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

const HDSMonitoring = () => {
  const { metrics, auditHistory, activeAlerts, loading, refresh } = useHDSMonitoring();
  const { summary: ocrSummary, loading: ocrLoading } = useOCRCostSummary();
  const navigate = useNavigate();

  const getNextQuarterDate = () => {
    const now = new Date();
    const month = now.getMonth();
    const year = now.getFullYear();
    
    let nextQuarter;
    if (month < 3) nextQuarter = new Date(year, 3, 1);
    else if (month < 6) nextQuarter = new Date(year, 6, 1);
    else if (month < 9) nextQuarter = new Date(year, 9, 1);
    else nextQuarter = new Date(year + 1, 0, 1);

    return nextQuarter.toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background p-6">
        <div className="max-w-7xl mx-auto space-y-6">
          <Skeleton className="h-12 w-64" />
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-32" />
            ))}
          </div>
          <Skeleton className="h-96" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Shield className="h-8 w-8 text-primary" />
            <div>
              <h1 className="text-3xl font-bold">Surveillance HDS</h1>
              <p className="text-muted-foreground">
                Monitoring temps réel de la conformité HDS
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button onClick={() => navigate('/hds-certification')} variant="default">
              <FileCheck className="h-4 w-4 mr-2" />
              Certification Production
            </Button>
            <Button onClick={refresh} variant="outline" size="sm">
              <RefreshCw className="h-4 w-4 mr-2" />
              Actualiser
            </Button>
          </div>
        </div>

        {/* Summary Widget */}
        {metrics && auditHistory.length > 0 && (
          <HDSSummaryWidget
            lastAuditDate={
              auditHistory[0]?.date_execution
                ? format(new Date(auditHistory[0].date_execution), "dd/MM/yyyy")
                : null
            }
            currentScore={metrics.score}
            currentStatus={metrics.status}
            nextScheduledDate={getNextQuarterDate()}
          />
        )}

        {/* Metrics Cards */}
        {metrics && (
          <HDSMetricsCard
            score={metrics.score}
            status={metrics.status}
            certificationDate={metrics.certificationDate}
            locked={metrics.locked}
          />
        )}

        {/* OCR Cost Monitoring KPIs */}
        {ocrSummary && !ocrLoading && (
          <Card className="border-primary/50">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <DollarSign className="h-5 w-5 text-primary" />
                    Coûts OCR - Google Vision API
                  </CardTitle>
                  <CardDescription>
                    Monitoring mensuel des coûts d'analyse OCR
                  </CardDescription>
                </div>
                <Button onClick={() => navigate('/ocr-cost-monitoring')} variant="outline" size="sm">
                  Détails complets
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 md:grid-cols-4">
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Documents traités</p>
                  <p className="text-2xl font-bold">{ocrSummary.documents_used}/1000</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Quota restant</p>
                  <p className="text-2xl font-bold text-green-600">{ocrSummary.free_remaining}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Coût estimé</p>
                  <p className="text-2xl font-bold">${ocrSummary.cost_usd.toFixed(2)}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Utilisation</p>
                  <div className="flex items-center gap-2">
                    <p className="text-2xl font-bold">{Math.round(ocrSummary.usage_pct)}%</p>
                    <span className={`text-xs px-2 py-1 rounded ${
                      ocrSummary.status === 'OK' ? 'bg-green-100 text-green-800' :
                      ocrSummary.status === 'WARNING' ? 'bg-yellow-100 text-yellow-800' :
                      ocrSummary.status === 'CRITICAL' ? 'bg-orange-100 text-orange-800' :
                      'bg-red-100 text-red-800'
                    }`}>
                      {ocrSummary.status}
                    </span>
                  </div>
                </div>
              </div>
              <div className="mt-4">
                <Progress 
                  value={ocrSummary.usage_pct} 
                  className={`h-2 ${
                    ocrSummary.usage_pct < 80 ? 'bg-green-200' :
                    ocrSummary.usage_pct < 90 ? 'bg-yellow-200' :
                    ocrSummary.usage_pct < 100 ? 'bg-orange-200' :
                    'bg-red-200'
                  }`}
                />
              </div>
              {ocrSummary.alerts_active > 0 && (
                <div className="mt-4 p-3 bg-yellow-50 dark:bg-yellow-950 border border-yellow-200 dark:border-yellow-800 rounded-lg">
                  <p className="text-sm text-yellow-800 dark:text-yellow-200">
                    ⚠️ {ocrSummary.alerts_active} alerte(s) active(s) liée(s) aux coûts OCR
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Chart and Alerts */}
        <div className="grid gap-6 lg:grid-cols-2">
          <AuditHistoryChart audits={auditHistory} />
          <ActiveAlertsList alerts={activeAlerts} />
        </div>

        {/* Quarterly Check and Export Controls */}
        <div className="grid gap-6 lg:grid-cols-2">
          <HDSQuarterlyStatus />
          <HDSExportControls />
        </div>

        {/* Audit History Table */}
        <AuditHistoryTable audits={auditHistory} />

        {/* Footer Info */}
        <div className="flex items-center justify-between p-4 bg-muted/30 rounded-lg border border-border">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <div className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
            Surveillance active - Mise à jour automatique en temps réel
          </div>
          <div className="text-xs text-muted-foreground">
            Tag: production-certified-hds-v1.0
          </div>
        </div>
      </div>
    </div>
  );
};

export default HDSMonitoring;
