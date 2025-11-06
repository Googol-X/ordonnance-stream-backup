import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useRunbook } from "@/hooks/useRunbook";
import { 
  Calendar, Clock, CheckCircle2, AlertTriangle, XCircle,
  RefreshCw, Loader2, FileText, Activity
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

export default function Runbook() {
  const {
    loading,
    error,
    reports,
    executeDailyChecks,
    executeWeeklyChecks,
    executeMonthlyChecks,
    refreshReports,
  } = useRunbook();

  const { toast } = useToast();
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [currentResult, setCurrentResult] = useState<any>(null);

  const handleDailyChecks = async () => {
    setActionLoading('daily');
    try {
      const result = await executeDailyChecks();
      setCurrentResult(result);
      toast({
        title: "Contrôles quotidiens terminés",
        description: `Status: ${result.status}`,
        variant: result.status === 'FAIL' ? 'destructive' : 'default'
      });
    } catch (err: any) {
      toast({
        title: "Erreur",
        description: err.message,
        variant: "destructive"
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleWeeklyChecks = async () => {
    setActionLoading('weekly');
    try {
      const result = await executeWeeklyChecks();
      setCurrentResult(result);
      toast({
        title: "Contrôles hebdomadaires terminés",
        description: `Status: ${result.status}`
      });
    } catch (err: any) {
      toast({
        title: "Erreur",
        description: err.message,
        variant: "destructive"
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleMonthlyChecks = async () => {
    setActionLoading('monthly');
    try {
      const result = await executeMonthlyChecks();
      setCurrentResult(result);
      toast({
        title: "Contrôles mensuels terminés",
        description: `Status: ${result.status}`
      });
    } catch (err: any) {
      toast({
        title: "Erreur",
        description: err.message,
        variant: "destructive"
      });
    } finally {
      setActionLoading(null);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'PASS':
        return <Badge className="bg-green-500"><CheckCircle2 className="h-3 w-3 mr-1" />PASS</Badge>;
      case 'WARNING':
        return <Badge className="bg-yellow-500"><AlertTriangle className="h-3 w-3 mr-1" />WARNING</Badge>;
      case 'FAIL':
        return <Badge variant="destructive"><XCircle className="h-3 w-3 mr-1" />FAIL</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const getCheckIcon = (status: string) => {
    switch (status) {
      case 'PASS':
        return <CheckCircle2 className="h-4 w-4 text-green-500" />;
      case 'WARNING':
        return <AlertTriangle className="h-4 w-4 text-yellow-500" />;
      case 'FAIL':
        return <XCircle className="h-4 w-4 text-red-500" />;
      default:
        return <Activity className="h-4 w-4" />;
    }
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Runbook Opérationnel</h1>
          <p className="text-muted-foreground mt-2">
            Procédures de contrôle et maintenance quotidienne, hebdomadaire et mensuelle
          </p>
        </div>
        <Button
          onClick={refreshReports}
          disabled={loading}
          variant="outline"
          size="sm"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </Button>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Erreur</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Action Buttons */}
      <div className="grid grid-cols-3 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Calendar className="h-5 w-5" />
              Quotidien
            </CardTitle>
            <CardDescription>Contrôles journaliers</CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              onClick={handleDailyChecks}
              disabled={actionLoading === 'daily'}
              className="w-full"
            >
              {actionLoading === 'daily' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Exécution...
                </>
              ) : (
                'Exécuter contrôles quotidiens'
              )}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Clock className="h-5 w-5" />
              Hebdomadaire
            </CardTitle>
            <CardDescription>Contrôles chaque semaine</CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              onClick={handleWeeklyChecks}
              disabled={actionLoading === 'weekly'}
              className="w-full"
            >
              {actionLoading === 'weekly' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Exécution...
                </>
              ) : (
                'Exécuter contrôles hebdomadaires'
              )}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <FileText className="h-5 w-5" />
              Mensuel
            </CardTitle>
            <CardDescription>Audit complet mensuel</CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              onClick={handleMonthlyChecks}
              disabled={actionLoading === 'monthly'}
              className="w-full"
            >
              {actionLoading === 'monthly' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Exécution...
                </>
              ) : (
                'Exécuter contrôles mensuels'
              )}
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Current Result */}
      {currentResult && (
        <Card className="border-2">
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span>Résultat du dernier contrôle</span>
              {getStatusBadge(currentResult.status)}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Checks */}
            <div>
              <h3 className="font-semibold mb-2">Vérifications effectuées:</h3>
              <div className="space-y-2">
                {currentResult.checks?.map((check: any, idx: number) => (
                  <div key={idx} className="flex items-center justify-between p-2 bg-muted rounded">
                    <div className="flex items-center gap-2">
                      {getCheckIcon(check.status)}
                      <div>
                        <div className="text-sm font-medium">{check.name}</div>
                        <div className="text-xs text-muted-foreground">
                          Objectif: {check.objective}
                        </div>
                      </div>
                    </div>
                    <div className="text-sm font-mono">{check.result}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Alerts */}
            {currentResult.alerts?.length > 0 && (
              <div>
                <h3 className="font-semibold mb-2">Alertes:</h3>
                <div className="space-y-2">
                  {currentResult.alerts.map((alert: any, idx: number) => (
                    <Alert key={idx} variant={alert.severity === 'CRITICAL' ? 'destructive' : 'default'}>
                      <AlertDescription>{alert.message}</AlertDescription>
                    </Alert>
                  ))}
                </div>
              </div>
            )}

            {/* Recommendations */}
            {currentResult.recommendations?.length > 0 && (
              <div>
                <h3 className="font-semibold mb-2">Recommandations:</h3>
                <ul className="list-disc list-inside space-y-1">
                  {currentResult.recommendations.map((rec: string, idx: number) => (
                    <li key={idx} className="text-sm">{rec}</li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Historical Reports */}
      <Card>
        <CardHeader>
          <CardTitle>Historique des rapports</CardTitle>
          <CardDescription>Archives des contrôles précédents</CardDescription>
        </CardHeader>
        <CardContent>
          <Accordion type="single" collapsible className="w-full">
            {reports.map((report) => (
              <AccordionItem key={report.report_id} value={report.report_id}>
                <AccordionTrigger>
                  <div className="flex items-center justify-between w-full pr-4">
                    <div className="flex items-center gap-3">
                      <Badge variant="outline">{report.report_type}</Badge>
                      {getStatusBadge(report.status)}
                      <span className="text-sm text-muted-foreground">
                        {new Date(report.created_at_utc).toLocaleString()}
                      </span>
                    </div>
                  </div>
                </AccordionTrigger>
                <AccordionContent>
                  <div className="space-y-3 pt-2">
                    <div className="space-y-2">
                      {report.checks_performed?.map((check: any, idx: number) => (
                        <div key={idx} className="flex items-center justify-between p-2 bg-muted/50 rounded text-sm">
                          <span>{check.name}</span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono">{check.result}</span>
                            {getCheckIcon(check.status)}
                          </div>
                        </div>
                      ))}
                    </div>
                    
                    {report.alerts_json?.length > 0 && (
                      <div className="text-sm">
                        <strong>Alertes: </strong>
                        {report.alerts_json.map((a: any, i: number) => (
                          <div key={i} className="text-muted-foreground">{a.message}</div>
                        ))}
                      </div>
                    )}
                  </div>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </CardContent>
      </Card>

      {/* Standard Actions */}
      <Card>
        <CardHeader>
          <CardTitle>Actions standard en cas d'alerte</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2 text-sm">
            <div className="p-3 bg-muted rounded">
              <strong>OCR FAILED {'>'} 5 docs:</strong> Vérifier vendor status
            </div>
            <div className="p-3 bg-muted rounded">
              <strong>Notifications failed {'>'} 10%:</strong> Vérifier Resend API
            </div>
            <div className="p-3 bg-muted rounded">
              <strong>Low confidence {'>'} 15%:</strong> Vérifier qualité images upload
            </div>
            <div className="p-3 bg-muted rounded">
              <strong>Urgences U1 anormales:</strong> Vérifier parsing et règles
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
