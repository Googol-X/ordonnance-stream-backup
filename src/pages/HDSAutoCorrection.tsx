import { useState } from "react";
import Header from "@/components/Header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Textarea } from "@/components/ui/textarea";
import { AutoCorrectionProgress } from "@/components/hds/AutoCorrectionProgress";
import { useHDSAutoCorrection } from "@/hooks/useHDSAutoCorrection";
import { useProduction } from "@/hooks/useProduction";
import { 
  Rocket, 
  AlertTriangle, 
  CheckCircle, 
  XCircle,
  Shield,
  Database,
  Activity,
  Download,
  RotateCcw
} from "lucide-react";

export default function HDSAutoCorrection() {
  const { environment, loading: configLoading, alerts } = useProduction();
  const { 
    loading, 
    progress, 
    currentStep, 
    steps, 
    result,
    startAutoCorrection,
    rollback 
  } = useHDSAutoCorrection();

  const [startTime, setStartTime] = useState<Date | null>(null);
  const [showRollback, setShowRollback] = useState(false);
  const [rollbackReason, setRollbackReason] = useState("");

  const handleStart = async () => {
    setStartTime(new Date());
    await startAutoCorrection();
  };

  const handleRollback = async () => {
    if (!rollbackReason.trim()) {
      return;
    }
    await rollback(rollbackReason);
    setShowRollback(false);
    setRollbackReason("");
  };

  const criticalAlerts = alerts.filter(a => a.severity === 'CRITICAL').length;
  const canStart = environment === 'PREPROD' && criticalAlerts === 0 && !loading;

  return (
    <div className="min-h-screen bg-background">
      <Header />
      
      <main className="container mx-auto px-4 py-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-foreground">
              🏥 HDS Auto-Correction
            </h1>
            <p className="text-muted-foreground mt-1">
              Automated HDS compliance validation and production activation
            </p>
          </div>

          <Badge
            variant={environment === 'PRODUCTION' ? 'default' : 'secondary'}
            className="text-lg px-4 py-2"
          >
            {environment}
          </Badge>
        </div>

        {/* Status Overview */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Environment
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{environment}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Critical Alerts
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-2">
                <div className="text-2xl font-bold">{criticalAlerts}</div>
                {criticalAlerts === 0 ? (
                  <CheckCircle className="h-5 w-5 text-green-500" />
                ) : (
                  <AlertTriangle className="h-5 w-5 text-destructive" />
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                MFA Status
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-2">
                <Shield className="h-5 w-5 text-muted-foreground" />
                <span className="text-sm">Manual Check Required</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Last Backup
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-2">
                <Database className="h-5 w-5 text-muted-foreground" />
                <span className="text-sm">Check Manually</span>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Pre-flight Warnings */}
        {criticalAlerts > 0 && (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              {criticalAlerts} critical alert(s) must be resolved before production activation
            </AlertDescription>
          </Alert>
        )}

        {environment === 'PRODUCTION' && !result && (
          <Alert>
            <Activity className="h-4 w-4" />
            <AlertDescription>
              System is already in PRODUCTION mode. Use emergency rollback if needed.
            </AlertDescription>
          </Alert>
        )}

        {/* Main Action Card */}
        <Card className="border-border">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Rocket className="h-5 w-5" />
              Auto-Correction Sequence
            </CardTitle>
            <CardDescription>
              This will run all checks, tests, and switch to production if validation passes
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!result && !loading && (
              <>
                <div className="space-y-2 text-sm text-muted-foreground">
                  <p className="font-medium text-foreground">The sequence will:</p>
                  <ul className="list-disc list-inside space-y-1 ml-2">
                    <li>Run preflight checks (MFA, environment, alerts)</li>
                    <li>Execute E2E tests with PII detection (all 4 channels)</li>
                    <li>Generate HDS compliance report (score must be ≥90)</li>
                    <li>Switch to PRODUCTION environment if all checks pass</li>
                    <li>Archive certification and create audit trail</li>
                  </ul>
                </div>

                <Alert>
                  <AlertTriangle className="h-4 w-4" />
                  <AlertDescription>
                    <strong>Warning:</strong> This action will modify system configuration and
                    switch to production mode. Make sure you have a recent backup.
                  </AlertDescription>
                </Alert>

                <Button
                  onClick={handleStart}
                  disabled={!canStart || configLoading}
                  size="lg"
                  className="w-full"
                >
                  <Rocket className="mr-2 h-4 w-4" />
                  Launch Auto-Correction
                </Button>
              </>
            )}

            {loading && (
              <AutoCorrectionProgress
                progress={progress}
                currentStep={currentStep}
                steps={steps}
                startTime={startTime}
              />
            )}

            {result && !loading && (
              <div className="space-y-4">
                <Alert variant={result.success ? "default" : "destructive"}>
                  {result.success ? (
                    <CheckCircle className="h-4 w-4" />
                  ) : (
                    <XCircle className="h-4 w-4" />
                  )}
                  <AlertDescription className="font-medium">
                    {result.message}
                  </AlertDescription>
                </Alert>

                {result.success && result.summary && (
                  <Card className="bg-muted/30">
                    <CardHeader>
                      <CardTitle className="text-lg">✅ Certification Summary</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <span className="text-muted-foreground">Environment:</span>
                          <span className="ml-2 font-bold">{result.summary.environment}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">HDS Score:</span>
                          <span className="ml-2 font-bold">{result.summary.hds_score}/100</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">E2E Pass Rate:</span>
                          <span className="ml-2 font-bold">{result.summary.e2e_pass_rate}%</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Duration:</span>
                          <span className="ml-2 font-bold">
                            {Math.round(result.summary.duration_ms / 1000)}s
                          </span>
                        </div>
                      </div>
                      <div className="pt-2 border-t border-border mt-4">
                        <span className="text-muted-foreground">Certified at:</span>
                        <span className="ml-2 font-mono text-xs">
                          {new Date(result.summary.certified_at).toLocaleString()}
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {result.steps && result.steps.length > 0 && (
                  <AutoCorrectionProgress
                    progress={100}
                    currentStep="Completed"
                    steps={result.steps}
                    startTime={startTime}
                  />
                )}

                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    onClick={() => window.location.href = '/hds-certification'}
                    className="flex-1"
                  >
                    <Download className="mr-2 h-4 w-4" />
                    View Full Report
                  </Button>
                  
                  {result.success && (
                    <Button
                      variant="outline"
                      onClick={() => window.location.href = '/hds-production-control'}
                      className="flex-1"
                    >
                      <Activity className="mr-2 h-4 w-4" />
                      Production Monitoring
                    </Button>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Emergency Rollback */}
        {environment === 'PRODUCTION' && (
          <Card className="border-destructive/50">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-destructive">
                <RotateCcw className="h-5 w-5" />
                Emergency Rollback
              </CardTitle>
              <CardDescription>
                Immediately revert to PREPROD mode in case of critical issues
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {!showRollback ? (
                <Button
                  variant="destructive"
                  onClick={() => setShowRollback(true)}
                  disabled={loading}
                >
                  <RotateCcw className="mr-2 h-4 w-4" />
                  Initiate Emergency Rollback
                </Button>
              ) : (
                <div className="space-y-4">
                  <Textarea
                    placeholder="Reason for rollback (required)..."
                    value={rollbackReason}
                    onChange={(e) => setRollbackReason(e.target.value)}
                    rows={3}
                  />
                  <div className="flex gap-2">
                    <Button
                      variant="destructive"
                      onClick={handleRollback}
                      disabled={!rollbackReason.trim() || loading}
                    >
                      Confirm Rollback
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setShowRollback(false);
                        setRollbackReason("");
                      }}
                      disabled={loading}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
