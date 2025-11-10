import { useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { GoLiveValidationDashboard } from "@/components/hds/GoLiveValidationDashboard";
import { HDSResolutionDashboard } from "@/components/hds/HDSResolutionDashboard";
import { useHDSGoLive } from "@/hooks/useHDSGoLive";
import { AlertCircle, CheckCircle2, XCircle } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

export default function HDSGoLive() {
  const {
    loading,
    validating,
    validationStatus,
    criteria,
    result,
    validateCriteria,
    launchGoLive
  } = useHDSGoLive();

  useEffect(() => {
    validateCriteria();
  }, []);

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-4xl font-bold mb-2">🚀 HDS Go Live Automation</h1>
        <p className="text-muted-foreground">
          Automated production certification and activation system
        </p>
      </div>

      {/* Pre-Flight Warning */}
      <Alert>
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>
          <strong>Important:</strong> This process will automatically validate all HDS criteria,
          run E2E tests, and switch to PRODUCTION environment if all checks pass.
          Make sure you have reviewed all recent changes and alerts before proceeding.
        </AlertDescription>
      </Alert>

      {/* Resolution Dashboard - Show when validation fails */}
      {validationStatus === 'failed' && (
        <HDSResolutionDashboard />
      )}

      {/* Validation Dashboard */}
      <GoLiveValidationDashboard
        criteria={criteria}
        loading={loading}
        validating={validating}
        onRefresh={validateCriteria}
        onLaunch={() => launchGoLive(false)}
      />

      {/* Result Display */}
      {result && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              {result.success ? (
                <CheckCircle2 className="h-6 w-6 text-green-500" />
              ) : (
                <XCircle className="h-6 w-6 text-destructive" />
              )}
              <CardTitle>
                {result.success ? 'Production Activated' : 'Go Live Blocked'}
              </CardTitle>
            </div>
            <CardDescription>{result.message}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">Status:</span>
              <Badge variant={result.success ? 'default' : 'destructive'}>
                {result.status}
              </Badge>
            </div>

            {result.success && result.metrics && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="p-3 border rounded-lg">
                  <div className="text-sm text-muted-foreground">HDS Score</div>
                  <div className="text-2xl font-bold">{result.metrics.hds_health_score}</div>
                </div>
                <div className="p-3 border rounded-lg">
                  <div className="text-sm text-muted-foreground">PII Sanitization</div>
                  <div className="text-2xl font-bold">{result.metrics.pii_sanitization_rate}%</div>
                </div>
                <div className="p-3 border rounded-lg">
                  <div className="text-sm text-muted-foreground">Cron Success</div>
                  <div className="text-2xl font-bold">{result.metrics.cron_success_rate}%</div>
                </div>
                <div className="p-3 border rounded-lg">
                  <div className="text-sm text-muted-foreground">E2E Pass Rate</div>
                  <div className="text-2xl font-bold">{result.metrics.e2e_pass_rate}%</div>
                </div>
              </div>
            )}

            {!result.success && result.failures && result.failures.length > 0 && (
              <div>
                <h3 className="font-semibold mb-2">Failed Criteria:</h3>
                <div className="space-y-2">
                  {result.failures.map((failure: any, idx: number) => (
                    <div key={idx} className="p-3 border border-destructive rounded-lg bg-destructive/5">
                      <div className="font-medium">{failure.label}</div>
                      <div className="text-sm text-muted-foreground">
                        Required: {failure.required} | Actual: {failure.actual}
                      </div>
                      <Badge variant="destructive" className="mt-1">
                        {failure.severity}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {result.certification && (
              <div className="p-4 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg">
                <div className="font-semibold text-green-900 dark:text-green-100">
                  ✅ Certification Archived
                </div>
                <div className="text-sm text-green-700 dark:text-green-300 mt-1">
                  Certified at: {new Date(result.certification.timestamp).toLocaleString()}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Info Card */}
      <Card>
        <CardHeader>
          <CardTitle>📋 Process Overview</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3 text-sm">
            <div className="flex items-start gap-2">
              <div className="font-bold min-w-[100px]">Phase 1:</div>
              <div>Pre-verification - Collect and validate all HDS metrics</div>
            </div>
            <div className="flex items-start gap-2">
              <div className="font-bold min-w-[100px]">Phase 2:</div>
              <div>E2E Testing - Run comprehensive end-to-end tests with PII detection</div>
            </div>
            <div className="flex items-start gap-2">
              <div className="font-bold min-w-[100px]">Phase 3:</div>
              <div>HDS Report - Generate compliance report with all audit trails</div>
            </div>
            <div className="flex items-start gap-2">
              <div className="font-bold min-w-[100px]">Phase 4:</div>
              <div>Production Switch - Update system configuration to PRODUCTION</div>
            </div>
            <div className="flex items-start gap-2">
              <div className="font-bold min-w-[100px]">Phase 5:</div>
              <div>Archiving - Store certification documents in secure storage</div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
