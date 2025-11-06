import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { usePreProd } from "@/hooks/usePreProd";
import { CheckCircle2, XCircle, AlertTriangle, PlayCircle, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

export default function PreProduction() {
  const { loading, error, results, runValidation } = usePreProd();
  const { toast } = useToast();
  const [validationStarted, setValidationStarted] = useState(false);

  const handleRunValidation = async () => {
    setValidationStarted(true);
    try {
      await runValidation();
      toast({
        title: "Validation Complete",
        description: "Pre-production validation has finished.",
      });
    } catch (err: any) {
      toast({
        title: "Validation Error",
        description: err.message,
        variant: "destructive",
      });
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'PASS':
      case 'READY_FOR_GO_ON':
        return <CheckCircle2 className="h-5 w-5 text-green-500" />;
      case 'WARN':
      case 'WARNINGS':
      case 'READY_WITH_WARNINGS':
        return <AlertTriangle className="h-5 w-5 text-yellow-500" />;
      case 'FAIL':
      case 'BLOCKED':
        return <XCircle className="h-5 w-5 text-red-500" />;
      default:
        return null;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'PASS':
      case 'READY_FOR_GO_ON':
        return <Badge className="bg-green-500">✅ READY FOR GO-ON</Badge>;
      case 'WARN':
      case 'WARNINGS':
      case 'READY_WITH_WARNINGS':
        return <Badge className="bg-yellow-500">⚠ READY WITH WARNINGS</Badge>;
      case 'FAIL':
      case 'BLOCKED':
        return <Badge variant="destructive">❌ BLOCKED</Badge>;
      default:
        return <Badge variant="outline">Pending</Badge>;
    }
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Pré-Production & Stabilisation</h1>
          <p className="text-muted-foreground mt-2">
            Validation complète du système avant mise en production
          </p>
        </div>
        <Button
          onClick={handleRunValidation}
          disabled={loading}
          size="lg"
          className="gap-2"
        >
          {loading ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              Validation en cours...
            </>
          ) : (
            <>
              <PlayCircle className="h-5 w-5" />
              Lancer Validation Pré-Prod
            </>
          )}
        </Button>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Erreur</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {!validationStarted && !results && (
        <Card>
          <CardHeader>
            <CardTitle>Démarrer la Validation</CardTitle>
            <CardDescription>
              La validation pré-production exécutera les tests suivants :
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
                Vérification des secrets et variables d'environnement
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
                Contrôle des modules pipeline (ingestion → notification)
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
                Tests de qualité automatisés (20 documents)
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
                Validation conformité RGPD
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
                Test système de notifications
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
                Génération rapport final
              </li>
            </ul>
          </CardContent>
        </Card>
      )}

      {loading && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Loader2 className="h-5 w-5 animate-spin" />
              Validation en cours...
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Progress value={undefined} className="w-full" />
            <p className="text-sm text-muted-foreground mt-4">
              Cette opération peut prendre plusieurs minutes...
            </p>
          </CardContent>
        </Card>
      )}

      {results && (
        <div className="space-y-6">
          {/* Final Status */}
          {results.summary && (
            <Card className="border-2">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-2xl">Statut Final</CardTitle>
                  {getStatusBadge(results.summary.status)}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {results.summary.summary && (
                  <>
                    <div className="grid grid-cols-4 gap-4">
                      <div>
                        <div className="text-2xl font-bold">{results.summary.summary.metrics.total_checks}</div>
                        <div className="text-sm text-muted-foreground">Total Checks</div>
                      </div>
                      <div>
                        <div className="text-2xl font-bold text-green-500">
                          {results.summary.summary.metrics.passed_checks}
                        </div>
                        <div className="text-sm text-muted-foreground">Passed</div>
                      </div>
                      <div>
                        <div className="text-2xl font-bold text-red-500">
                          {results.summary.summary.metrics.failed_checks}
                        </div>
                        <div className="text-sm text-muted-foreground">Failed</div>
                      </div>
                      <div>
                        <div className="text-2xl font-bold">{results.summary.summary.metrics.pass_rate}%</div>
                        <div className="text-sm text-muted-foreground">Success Rate</div>
                      </div>
                    </div>

                    <Progress value={parseFloat(results.summary.summary.metrics.pass_rate)} className="h-2" />

                    {results.summary.blocking_issues && results.summary.blocking_issues.length > 0 && (
                      <Alert variant="destructive">
                        <AlertTitle>Problèmes bloquants</AlertTitle>
                        <AlertDescription>
                          <ul className="list-disc pl-4 space-y-1">
                            {results.summary.blocking_issues.map((issue: string, i: number) => (
                              <li key={i}>{issue}</li>
                            ))}
                          </ul>
                        </AlertDescription>
                      </Alert>
                    )}

                    <div className="text-sm text-muted-foreground italic">
                      {results.summary.recommendation}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          )}

          {/* Individual Test Results */}
          <div className="grid grid-cols-2 gap-4">
            {/* Preflight */}
            {results.preflight && (
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="flex items-center gap-2">
                      {getStatusIcon(results.preflight.status)}
                      Preflight Check
                    </CardTitle>
                    {getStatusBadge(results.preflight.status)}
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-sm space-y-2">
                    <div>Total: {results.preflight.summary?.total_checks || 0} checks</div>
                    <div className="text-green-500">Passed: {results.preflight.summary?.passed || 0}</div>
                    <div className="text-red-500">Failed: {results.preflight.summary?.failed || 0}</div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Quality */}
            {results.quality && (
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="flex items-center gap-2">
                      {getStatusIcon(results.quality.status)}
                      Quality Suite
                    </CardTitle>
                    {getStatusBadge(results.quality.status)}
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-sm space-y-2">
                    <div>Documents tested: {results.quality.total_docs || 0}</div>
                    <div className="text-green-500">Passed: {results.quality.passed || 0}</div>
                    <div className="text-red-500">Failed: {results.quality.failed || 0}</div>
                    <div className="font-bold">Pass Rate: {results.quality.pass_rate?.toFixed(1)}%</div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* RGPD */}
            {results.rgpd && (
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="flex items-center gap-2">
                      {getStatusIcon(results.rgpd.status)}
                      RGPD Compliance
                    </CardTitle>
                    {getStatusBadge(results.rgpd.status)}
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-sm space-y-2">
                    <div>Total: {results.rgpd.total_checks || 0} checks</div>
                    <div className="text-green-500">Passed: {results.rgpd.passed || 0}</div>
                    <div className="text-red-500">Failed: {results.rgpd.failed || 0}</div>
                    <div>Retention: {results.rgpd.retention_days} days</div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Notifications */}
            {results.notifications && (
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="flex items-center gap-2">
                      {getStatusIcon(results.notifications.status)}
                      Notifications
                    </CardTitle>
                    {getStatusBadge(results.notifications.status)}
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-sm space-y-2">
                    <div>Total: {results.notifications.total_checks || 0} checks</div>
                    <div className="text-green-500">Passed: {results.notifications.passed || 0}</div>
                    <div className="text-red-500">Failed: {results.notifications.failed || 0}</div>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
