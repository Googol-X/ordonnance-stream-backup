import { useState } from "react";
import Header from "@/components/Header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { HDSHealthChart } from "@/components/hds/HDSHealthChart";
import { useHDSPostLiveMonitoring } from "@/hooks/useHDSPostLiveMonitoring";
import { 
  Activity, 
  Shield, 
  AlertTriangle, 
  CheckCircle, 
  TrendingUp,
  RefreshCw,
  Clock,
  Database,
  Lock
} from "lucide-react";

export default function HDSPostLiveMonitoring() {
  const { loading, reports, latestScore, trendData, triggerManualCheck } = useHDSPostLiveMonitoring();
  const [checking, setChecking] = useState(false);

  const handleManualCheck = async () => {
    setChecking(true);
    try {
      await triggerManualCheck();
    } finally {
      setChecking(false);
    }
  };

  const getStatusColor = (score: number | null) => {
    if (!score) return "text-muted-foreground";
    if (score >= 90) return "text-green-500";
    if (score >= 80) return "text-yellow-500";
    return "text-destructive";
  };

  const getStatusBadge = (score: number | null) => {
    if (!score) return <Badge variant="secondary">Inconnu</Badge>;
    if (score >= 90) return <Badge className="bg-green-500">🟢 Conforme</Badge>;
    if (score >= 80) return <Badge className="bg-yellow-500">🟠 Surveillance</Badge>;
    return <Badge variant="destructive">🔴 Intervention</Badge>;
  };

  const latestReport = reports[0];

  return (
    <div className="min-h-screen bg-background">
      <Header />
      
      <main className="container mx-auto px-4 py-8 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold flex items-center gap-2">
              <Activity className="h-8 w-8 text-primary" />
              Surveillance Continue HDS
            </h1>
            <p className="text-muted-foreground mt-1">
              Monitoring post-certification - Conformité HDS en production
            </p>
          </div>
          
          <Button
            onClick={handleManualCheck}
            disabled={checking || loading}
            size="lg"
          >
            {checking ? (
              <>
                <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                Vérification...
              </>
            ) : (
              <>
                <Shield className="h-4 w-4 mr-2" />
                Vérification Immédiate
              </>
            )}
          </Button>
        </div>

        {/* Current Status */}
        <Alert className={latestScore && latestScore >= 90 ? "border-green-500" : ""}>
          <div className="flex items-center justify-between w-full">
            <div className="flex items-center gap-3">
              {latestScore && latestScore >= 90 ? (
                <CheckCircle className="h-6 w-6 text-green-500" />
              ) : (
                <AlertTriangle className="h-6 w-6 text-yellow-500" />
              )}
              <div>
                <AlertDescription className="font-semibold text-lg m-0">
                  Statut Global: {getStatusBadge(latestScore)}
                </AlertDescription>
                {latestReport && (
                  <p className="text-sm text-muted-foreground mt-1">
                    Dernière mise à jour: {new Date(latestReport.created_at).toLocaleString('fr-FR')}
                  </p>
                )}
              </div>
            </div>
            <div className="text-right">
              <div className={`text-4xl font-bold ${getStatusColor(latestScore)}`}>
                {latestScore || '--'}
              </div>
              <div className="text-sm text-muted-foreground">/ 100</div>
            </div>
          </div>
        </Alert>

        {/* Key Metrics */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                <Lock className="h-4 w-4" />
                Sanitisation PII
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {latestReport?.pii_sanitization_rate?.toFixed(1) || '--'}%
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                Objectif: ≥ 99%
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                <Clock className="h-4 w-4" />
                Cron Jobs
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {latestReport?.cron_success_rate?.toFixed(1) || '--'}%
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                Objectif: ≥ 95%
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                <Database className="h-4 w-4" />
                Erreurs Audit
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {latestReport?.audit_errors_rate?.toFixed(2) || '--'}%
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                Objectif: ≤ 1%
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                <AlertTriangle className="h-4 w-4" />
                Alertes Critiques
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {latestReport?.alerts_count || 0}
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                Objectif: 0
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Charts */}
        <div className="grid gap-6 md:grid-cols-2">
          <HDSHealthChart
            data={trendData}
            title="Évolution du Score HDS (7 jours)"
            dataKeys={[
              { key: 'score', name: 'Score HDS', color: 'hsl(var(--primary))' }
            ]}
          />

          <HDSHealthChart
            data={trendData}
            title="Taux de Sanitisation PII (%)"
            dataKeys={[
              { key: 'pii_rate', name: 'Sanitisation', color: 'hsl(var(--chart-1))' }
            ]}
          />

          <HDSHealthChart
            data={trendData}
            title="Succès des Cron Jobs (%)"
            dataKeys={[
              { key: 'cron_rate', name: 'Taux de succès', color: 'hsl(var(--chart-2))' }
            ]}
          />

          <HDSHealthChart
            data={trendData}
            title="Alertes Critiques Actives"
            dataKeys={[
              { key: 'alerts', name: 'Alertes', color: 'hsl(var(--destructive))' }
            ]}
          />
        </div>

        {/* Recent Reports */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5" />
              Rapports Récents
            </CardTitle>
            <CardDescription>
              Historique des 10 dernières vérifications
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {loading ? (
                <div className="text-center py-8 text-muted-foreground">
                  Chargement...
                </div>
              ) : reports.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  Aucun rapport disponible
                </div>
              ) : (
                reports.slice(0, 10).map((report) => (
                  <div
                    key={report.id}
                    className="flex items-center justify-between p-3 bg-muted/30 rounded-lg border border-border/50"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`text-2xl font-bold ${getStatusColor(report.score)}`}>
                        {report.score}
                      </div>
                      <div>
                        <div className="text-sm font-medium">
                          {new Date(report.created_at).toLocaleString('fr-FR')}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          PII: {report.pii_sanitization_rate?.toFixed(1)}% | 
                          Cron: {report.cron_success_rate?.toFixed(1)}% | 
                          Alertes: {report.alerts_count}
                        </div>
                      </div>
                    </div>
                    {getStatusBadge(report.score)}
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        {/* Compliance Criteria */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5" />
              Critères de Conformité Continue
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg">
                <span className="text-sm font-medium">Score HDS</span>
                <Badge variant="outline">≥ 90/100</Badge>
              </div>
              <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg">
                <span className="text-sm font-medium">Sanitisation PII</span>
                <Badge variant="outline">≥ 99%</Badge>
              </div>
              <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg">
                <span className="text-sm font-medium">Erreurs Audit</span>
                <Badge variant="outline">≤ 1%</Badge>
              </div>
              <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg">
                <span className="text-sm font-medium">Succès Cron Jobs</span>
                <Badge variant="outline">≥ 95%</Badge>
              </div>
              <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg">
                <span className="text-sm font-medium">Alertes Critiques</span>
                <Badge variant="outline">= 0</Badge>
              </div>
              <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg">
                <span className="text-sm font-medium">Vérification</span>
                <Badge variant="outline">Toutes les 6h</Badge>
              </div>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
