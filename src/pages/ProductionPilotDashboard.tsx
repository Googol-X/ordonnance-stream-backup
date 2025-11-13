import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { useProductionPilot } from "@/hooks/useProductionPilot";
import { 
  Rocket, 
  Settings, 
  TestTube, 
  AlertCircle, 
  CheckCircle2, 
  XCircle,
  Download,
  RotateCcw,
  Loader2,
  Shield,
  FileText
} from "lucide-react";

export default function ProductionPilotDashboard() {
  const {
    loading,
    testRunning,
    rollbackRunning,
    config,
    report,
    recentRuns,
    checkConfiguration,
    launchProductionTest,
    forceRollback,
    fetchRecentRuns,
    downloadReport
  } = useProductionPilot();

  const [docId, setDocId] = useState("");
  const [pilotLbm, setPilotLbm] = useState("LBM_PILOT_ALPHA");

  useEffect(() => {
    checkConfiguration();
    fetchRecentRuns();
  }, []);

  const handleLaunchTest = async () => {
    if (!docId.trim()) {
      alert("Veuillez entrer un doc_id");
      return;
    }
    await launchProductionTest(docId, pilotLbm);
    fetchRecentRuns();
  };

  const handleForceRollback = async () => {
    if (!confirm("Confirmer le rollback forcé vers PREPROD ?")) return;
    await forceRollback("Rollback manuel depuis dashboard", report?.run_id);
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "CERTIFIED":
        return <Badge className="bg-green-500">✅ CERTIFIÉ</Badge>;
      case "BLOCKED":
        return <Badge variant="destructive">🚫 BLOQUÉ</Badge>;
      case "ROLLBACK":
        return <Badge variant="secondary">🔄 ROLLBACK</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  return (
    <div className="container mx-auto p-6 space-y-6 max-w-7xl">
      {/* Header */}
      <div>
        <h1 className="text-4xl font-bold mb-2 flex items-center gap-3">
          <Rocket className="h-10 w-10" />
          Production Pilot Go Live
        </h1>
        <p className="text-muted-foreground">
          Orchestration complète du passage en production avec OCR réel, notifications SMS et validation HDS
        </p>
      </div>

      {/* Configuration Status */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5" />
            Configuration Actuelle
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <Label className="text-xs text-muted-foreground">OCR Provider</Label>
              <div className="flex items-center gap-2 mt-1">
                <Badge variant={config?.ocr_provider === "google" ? "default" : "secondary"}>
                  {config?.ocr_provider || "..."}
                </Badge>
                {config?.ocr_valid && <CheckCircle2 className="h-4 w-4 text-green-500" />}
              </div>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">Notifications</Label>
              <div className="mt-1">
                <Badge variant={config?.notification_mode === "production" ? "default" : "outline"}>
                  {config?.notification_mode || "..."}
                </Badge>
              </div>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">Environnement</Label>
              <div className="mt-1">
                <Badge 
                  variant={config?.environment === "PRODUCTION" ? "default" : "secondary"}
                  className={config?.environment === "PRODUCTION" ? "bg-green-600" : ""}
                >
                  {config?.environment || "..."}
                </Badge>
              </div>
            </div>
            <div>
              <Button onClick={checkConfiguration} disabled={loading} variant="outline" size="sm">
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Rafraîchir"}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Test Patient Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TestTube className="h-5 w-5" />
            Lancer un Test Patient Complet
          </CardTitle>
          <CardDescription>
            Upload → OCR Google Vision → Pipeline → SMS Twilio → Validation HDS
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="docId">Document ID (doc_id)</Label>
              <Input
                id="docId"
                value={docId}
                onChange={(e) => setDocId(e.target.value)}
                placeholder="ex: DOC-12345"
              />
            </div>
            <div>
              <Label htmlFor="pilotLbm">LBM Pilote</Label>
              <Input
                id="pilotLbm"
                value={pilotLbm}
                onChange={(e) => setPilotLbm(e.target.value)}
                placeholder="ex: LBM_PILOT_ALPHA"
              />
            </div>
          </div>
          
          <Button 
            onClick={handleLaunchTest} 
            disabled={testRunning || !docId.trim()}
            className="w-full"
            size="lg"
          >
            {testRunning ? (
              <>
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                Test en cours...
              </>
            ) : (
              <>
                <Rocket className="mr-2 h-5 w-5" />
                Lancer le Test Production Complet
              </>
            )}
          </Button>

          {testRunning && (
            <div className="space-y-2">
              <Progress value={50} className="w-full" />
              <p className="text-sm text-muted-foreground text-center">
                Validation OCR → Pipeline → Notifications → HDS...
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Report Display */}
      {report && (
        <Card className={report.hds_go_live_status === "CERTIFIED" ? "border-green-500" : "border-yellow-500"}>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Rapport d'Exécution
              </CardTitle>
              {getStatusBadge(report.hds_go_live_status)}
            </div>
            <CardDescription>
              Run ID: {report.run_id} | Support: {report.support_code}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* OCR Results */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">OCR Test</Label>
                <div className="flex items-center gap-2">
                  {report.ocr_test_result === "success" ? (
                    <CheckCircle2 className="h-5 w-5 text-green-500" />
                  ) : (
                    <XCircle className="h-5 w-5 text-red-500" />
                  )}
                  <span className="font-semibold">{report.ocr_test_result}</span>
                </div>
                <p className="text-sm text-muted-foreground">
                  Confidence: {(report.ocr_confidence * 100).toFixed(1)}% | {report.ocr_latency_ms}ms
                </p>
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Notification SMS</Label>
                <div className="flex items-center gap-2">
                  {report.sms_status === "sent" ? (
                    <CheckCircle2 className="h-5 w-5 text-green-500" />
                  ) : (
                    <AlertCircle className="h-5 w-5 text-yellow-500" />
                  )}
                  <span className="font-semibold">{report.sms_status}</span>
                </div>
                {report.sms_sid && (
                  <p className="text-xs text-muted-foreground">SID: {report.sms_sid}</p>
                )}
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Score HDS</Label>
                <div className="flex items-center gap-2">
                  <Shield className="h-5 w-5" />
                  <span className="text-2xl font-bold">{report.hds_score}/100</span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {report.hds_validation_passed ? "✅ Validé" : "❌ Non validé"}
                </p>
              </div>
            </div>

            <Separator />

            {/* Rollback Info */}
            {report.rollback_state === "active" && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Rollback Actif</AlertTitle>
                <AlertDescription>
                  <p className="font-semibold">{report.rollback_reason}</p>
                  {report.rollback_actions && (
                    <ul className="mt-2 space-y-1 text-sm">
                      {report.rollback_actions.map((action, i) => (
                        <li key={i}>• {action}</li>
                      ))}
                    </ul>
                  )}
                </AlertDescription>
              </Alert>
            )}

            {/* Errors */}
            {report.errors && report.errors.length > 0 && (
              <Alert variant="destructive">
                <XCircle className="h-4 w-4" />
                <AlertTitle>Erreurs Détectées ({report.errors.length})</AlertTitle>
                <AlertDescription>
                  <ul className="space-y-1 text-sm">
                    {report.errors.map((err, i) => (
                      <li key={i}>• {err}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}

            {/* Success Info */}
            {report.hds_go_live_status === "CERTIFIED" && (
              <Alert className="border-green-500 bg-green-50 dark:bg-green-950">
                <CheckCircle2 className="h-4 w-4 text-green-600" />
                <AlertTitle className="text-green-800 dark:text-green-200">
                  ✅ Go Live Production Réussi !
                </AlertTitle>
                <AlertDescription className="text-green-700 dark:text-green-300">
                  <p>Environnement: <strong>{report.environment}</strong></p>
                  <p>LBM Pilote: <strong>{report.pilot_lbm}</strong></p>
                  <p>Alertes créées: {report.system_alerts_created} | Logs audit: {report.audit_logs_created}</p>
                </AlertDescription>
              </Alert>
            )}

            <div className="flex gap-2">
              <Button onClick={() => downloadReport(report)} variant="outline">
                <Download className="mr-2 h-4 w-4" />
                Télécharger Rapport JSON
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Rollback Section */}
      <Card className="border-yellow-500">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-yellow-700 dark:text-yellow-500">
            <RotateCcw className="h-5 w-5" />
            Rollback Manuel
          </CardTitle>
          <CardDescription>
            Forcer le retour en PREPROD et désactiver les fonctionnalités production
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button 
            onClick={handleForceRollback}
            disabled={rollbackRunning}
            variant="destructive"
            className="w-full"
          >
            {rollbackRunning ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Rollback en cours...
              </>
            ) : (
              <>
                <RotateCcw className="mr-2 h-4 w-4" />
                Forcer le Rollback vers PREPROD
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {/* Recent Runs */}
      {recentRuns.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Historique des Runs (10 derniers)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {recentRuns.map((run) => (
                <div key={run.id} className="flex items-center justify-between p-3 border rounded-lg">
                  <div>
                    <p className="font-semibold">{run.pilot_lbm}</p>
                    <p className="text-sm text-muted-foreground">
                      {new Date(run.started_at_utc).toLocaleString()} | Run: {run.run_id}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={run.status === "success" ? "default" : "secondary"}>
                      {run.status}
                    </Badge>
                    {run.hds_score && (
                      <Badge variant="outline">{run.hds_score}/100</Badge>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
