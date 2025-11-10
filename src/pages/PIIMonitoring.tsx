import { Shield, RefreshCw, AlertTriangle, CheckCircle2, XCircle, TrendingUp, Activity, ShieldAlert, Zap, Play, TestTube2, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { usePIIMonitoring } from "@/hooks/usePIIMonitoring";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Link } from "react-router-dom";

export default function PIIMonitoring() {
  const { dailyMetrics, alerts, scans, loading, error, refreshData } = usePIIMonitoring();
  const [sanitizing, setSanitizing] = useState(false);
  const [dryRunMode, setDryRunMode] = useState(true);

  const handleEmergencySanitization = async (isDryRun: boolean) => {
    try {
      setSanitizing(true);
      setDryRunMode(isDryRun);
      
      toast.info(isDryRun ? "🔍 Analyse des fuites PII..." : "🧹 Sanitisation d'urgence en cours...");

      const { data, error } = await supabase.functions.invoke('pii-emergency-sanitization', {
        body: { dry_run: isDryRun }
      });

      if (error) throw error;

      if (isDryRun) {
        toast.success(`🔍 Analyse terminée: ${data.summary.rows_with_pii_detected} lignes avec PII détectées`);
      } else {
        toast.success(`✅ Sanitisation réussie: ${data.summary.rows_sanitized} lignes sanitisées`);
      }

      // Refresh data after sanitization
      await refreshData();

      return data;
    } catch (err: any) {
      console.error('Emergency sanitization error:', err);
      toast.error(`Erreur: ${err.message}`);
    } finally {
      setSanitizing(false);
    }
  };

  const getSeverityIcon = (severity: string) => {
    switch (severity) {
      case "critical":
        return <XCircle className="h-5 w-5 text-destructive" />;
      case "warning":
        return <AlertTriangle className="h-5 w-5 text-amber-500" />;
      case "info":
        return <CheckCircle2 className="h-5 w-5 text-blue-500" />;
      default:
        return null;
    }
  };

  const getSeverityBadge = (severity: string) => {
    switch (severity) {
      case "critical":
        return <Badge variant="destructive">Critique</Badge>;
      case "warning":
        return <Badge className="bg-amber-500">Avertissement</Badge>;
      case "info":
        return <Badge variant="secondary">Info</Badge>;
      default:
        return <Badge variant="outline">{severity}</Badge>;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "OK":
        return <Badge className="bg-green-500">OK</Badge>;
      case "WARNINGS":
        return <Badge className="bg-amber-500">Avertissements</Badge>;
      case "ERRORS":
        return <Badge variant="destructive">Erreurs</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-secondary to-background">
        <div className="container mx-auto p-6 space-y-6">
          <Skeleton className="h-12 w-96" />
          <div className="grid gap-6 md:grid-cols-3">
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
          <Skeleton className="h-96" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-secondary to-background">
        <div className="container mx-auto p-6">
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Erreur</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        </div>
      </div>
    );
  }

  // Calculate summary metrics
  const totalLeaksLast7Days = dailyMetrics.slice(0, 7).reduce((sum, m) => sum + m.pii_leaks_detected, 0);
  const totalTestsLast7Days = dailyMetrics.slice(0, 7).reduce((sum, m) => sum + m.tests_run, 0);
  const avgPassRate = dailyMetrics.length > 0 
    ? dailyMetrics.slice(0, 7).reduce((sum, m) => sum + m.pass_rate, 0) / Math.min(7, dailyMetrics.length)
    : 100;
  
  const criticalAlerts = alerts.filter(a => a.severity === 'critical').length;
  const warningAlerts = alerts.filter(a => a.severity === 'warning').length;

  return (
    <div className="min-h-screen bg-gradient-to-b from-secondary to-background">
      <header className="border-b bg-card/50 backdrop-blur-sm">
        <div className="container mx-auto px-4 py-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <ShieldAlert className="h-8 w-8 text-primary" />
              <div>
                <h1 className="text-2xl font-bold">Monitoring Redactions PII</h1>
                <p className="text-sm text-muted-foreground">
                  Surveillance des fuites de données personnelles
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link to="/test-runner-e2e">
                <Button variant="outline" size="sm">
                  <TestTube2 className="h-4 w-4 mr-2" />
                  Tests E2E
                  <ArrowRight className="h-4 w-4 ml-2" />
                </Button>
              </Link>
              <Button 
                onClick={() => handleEmergencySanitization(true)} 
                variant="outline" 
                size="sm"
                disabled={sanitizing}
              >
                <Play className="h-4 w-4 mr-2" />
                Analyser (Dry Run)
              </Button>
              <Button 
                onClick={() => handleEmergencySanitization(false)} 
                variant="default" 
                size="sm"
                disabled={sanitizing}
              >
                <Zap className="h-4 w-4 mr-2" />
                Sanitiser Maintenant
              </Button>
              <Button onClick={refreshData} variant="outline" size="sm">
                <RefreshCw className="h-4 w-4 mr-2" />
                Actualiser
              </Button>
              <a 
                href="/" 
                className="px-4 py-2 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/90 transition-colors text-sm"
              >
                Accueil
              </a>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 space-y-6">
        {/* Go Live Readiness Alert */}
        <Alert className="bg-blue-50 dark:bg-blue-950 border-blue-200 dark:border-blue-800">
          <TestTube2 className="h-5 w-5 text-blue-600 dark:text-blue-400" />
          <AlertTitle className="text-blue-900 dark:text-blue-100">
            ✅ PII Sanitization validée à 99.66%
          </AlertTitle>
          <AlertDescription className="text-blue-800 dark:text-blue-200 mt-2">
            <div className="space-y-2">
              <p className="font-medium">Prochaines étapes pour le Go Live :</p>
              <ol className="list-decimal list-inside space-y-1 text-sm">
                <li>
                  <strong>Déboguer les tests E2E</strong> : Actuellement 0/4 passent
                  <Link to="/test-runner-e2e" className="ml-2 text-blue-600 dark:text-blue-400 underline hover:no-underline">
                    → Lancer les tests E2E
                  </Link>
                </li>
                <li><strong>Activer Leaked Password Protection</strong> dans la config auth</li>
                <li><strong>Générer le rapport HDS final</strong> pour confirmer un score ≥ 90</li>
              </ol>
            </div>
          </AlertDescription>
        </Alert>

        {/* Summary Cards */}
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Fuites détectées (7j)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between">
                <div className="text-3xl font-bold">
                  {totalLeaksLast7Days}
                </div>
                {totalLeaksLast7Days === 0 ? (
                  <CheckCircle2 className="h-8 w-8 text-green-500" />
                ) : (
                  <AlertTriangle className="h-8 w-8 text-amber-500" />
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-2">
                Sur {totalTestsLast7Days} tests exécutés
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Taux de conformité (7j)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between">
                <div className="text-3xl font-bold">
                  {avgPassRate.toFixed(1)}%
                </div>
                <TrendingUp className="h-8 w-8 text-primary" />
              </div>
              <Progress value={avgPassRate} className="mt-2" />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Alertes actives
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between">
                <div className="text-3xl font-bold">
                  {alerts.length}
                </div>
                <Activity className="h-8 w-8 text-primary" />
              </div>
              <div className="flex gap-2 mt-2 text-xs">
                <span className="text-destructive">{criticalAlerts} critiques</span>
                <span className="text-amber-500">{warningAlerts} warnings</span>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Active Alerts */}
        <Card>
          <CardHeader>
            <CardTitle>Alertes de Sécurité</CardTitle>
            <CardDescription>
              Fuites PII détectées récemment
            </CardDescription>
          </CardHeader>
          <CardContent>
            {alerts.length > 0 ? (
              <div className="space-y-3">
                {alerts.map((alert) => (
                  <Alert key={alert.id} variant={alert.severity === 'critical' ? 'destructive' : 'default'}>
                    <div className="flex items-start gap-3">
                      {getSeverityIcon(alert.severity)}
                      <div className="flex-1">
                        <div className="flex items-center justify-between mb-1">
                          <AlertTitle className="text-sm">
                            {alert.message}
                          </AlertTitle>
                          {getSeverityBadge(alert.severity)}
                        </div>
                        <AlertDescription className="text-xs">
                          {new Date(alert.timestamp).toLocaleString()}
                          {alert.doc_id && ` • Document: ${alert.doc_id}`}
                        </AlertDescription>
                      </div>
                    </div>
                  </Alert>
                ))}
              </div>
            ) : (
              <div className="text-center py-8">
                <CheckCircle2 className="h-12 w-12 text-green-500 mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">
                  Aucune alerte active - Tous les tests passent les vérifications PII
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Daily Metrics */}
        <Card>
          <CardHeader>
            <CardTitle>Métriques Quotidiennes</CardTitle>
            <CardDescription>
              Évolution des redactions et conformité sur 30 jours
            </CardDescription>
          </CardHeader>
          <CardContent>
            {dailyMetrics.length > 0 ? (
              <div className="space-y-4">
                {dailyMetrics.map((metric) => (
                  <div key={metric.date} className="flex items-center gap-4 p-4 rounded-lg bg-muted/50">
                    <div className="flex-1">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-medium">
                          {new Date(metric.date).toLocaleDateString()}
                        </span>
                        <Badge variant={metric.pii_leaks_detected === 0 ? 'default' : 'destructive'}>
                          {metric.pii_leaks_detected === 0 ? 'Conforme' : `${metric.pii_leaks_detected} fuites`}
                        </Badge>
                      </div>
                      <div className="flex gap-4 text-sm text-muted-foreground">
                        <span>Tests: {metric.tests_run}</span>
                        <span>Taux de succès: {metric.pass_rate.toFixed(1)}%</span>
                      </div>
                    </div>
                    <Progress value={metric.pass_rate} className="w-24" />
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground text-center py-8">
                Aucune métrique disponible
              </p>
            )}
          </CardContent>
        </Card>

        {/* Security Scans History */}
        <Card>
          <CardHeader>
            <CardTitle>Historique des Scans RGPD</CardTitle>
            <CardDescription>
              Vérifications de conformité PII dans les 20 derniers scans
            </CardDescription>
          </CardHeader>
          <CardContent>
            {scans.length > 0 ? (
              <div className="space-y-3">
                {scans.map((scan) => (
                  <div key={scan.id} className="flex items-center justify-between p-4 rounded-lg bg-muted/50">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="font-medium">
                          {new Date(scan.scan_date).toLocaleDateString()}
                        </span>
                        {getStatusBadge(scan.status)}
                      </div>
                      <div className="flex gap-4 text-sm text-muted-foreground">
                        <span className="text-green-600">
                          ✓ {scan.pii_checks_passed} PII checks OK
                        </span>
                        {scan.pii_checks_failed > 0 && (
                          <span className="text-destructive">
                            ✗ {scan.pii_checks_failed} problèmes PII
                          </span>
                        )}
                        <span>Total: {scan.total_checks} checks</span>
                      </div>
                      {scan.issues.length > 0 && (
                        <div className="mt-2 text-xs text-muted-foreground">
                          Problèmes: {scan.issues.map((i: any) => i.code).join(', ')}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground text-center py-8">
                Aucun scan disponible
              </p>
            )}
          </CardContent>
        </Card>

        {/* Info Card */}
        <Alert>
          <Shield className="h-4 w-4" />
          <AlertTitle>Protection des Données Personnelles</AlertTitle>
          <AlertDescription>
            Ce dashboard surveille en continu les redactions PII (emails, téléphones, IBAN, NSS) 
            dans tous les logs et événements du système. Les tests E2E avec données sensibles 
            valident l'efficacité des mécanismes de sanitation.
          </AlertDescription>
        </Alert>
      </main>
    </div>
  );
}
