import { useEffect } from "react";
import { useHDSGoLive } from "@/hooks/useHDSGoLive";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { RefreshCw, Rocket, ShieldCheck, AlertTriangle, Undo2 } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";

export default function HDSGoLive() {
  const {
    loading,
    validating,
    resolvingBlockers,
    validationStatus,
    criteria,
    result,
    blockerResolution,
    validateCriteria,
    resolveBlockers,
    launchGoLive
  } = useHDSGoLive();

  useEffect(() => {
    validateCriteria();
  }, []);

  const criticalCriteria = criteria.filter(c => c.severity === 'critical');
  const warningCriteria = criteria.filter(c => c.severity === 'warning');
  const passedCritical = criticalCriteria.filter(c => c.status === 'pass').length;
  const passedWarning = warningCriteria.filter(c => c.status === 'pass').length;

  const allCriticalPassed = criticalCriteria.every(c => c.status === 'pass');
  const canLaunch = allCriticalPassed && validationStatus === 'passed';

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">HDS Go-Live Control</h1>
          <p className="text-muted-foreground">Production deployment orchestration and validation</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => validateCriteria()}
          disabled={validating}
        >
          <RefreshCw className={`h-4 w-4 mr-2 ${validating ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Status Banner */}
      <Alert className={
        validationStatus === 'passed' ? 'border-green-500 bg-green-50 dark:bg-green-950' :
        validationStatus === 'failed' ? 'border-destructive bg-destructive/10' :
        'border-primary'
      }>
        <AlertDescription className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {validationStatus === 'passed' && <ShieldCheck className="h-5 w-5 text-green-600" />}
            {validationStatus === 'failed' && <AlertTriangle className="h-5 w-5 text-destructive" />}
            <span className="font-semibold">
              {validationStatus === 'idle' && 'Initializing validation...'}
              {validationStatus === 'validating' && 'Running validation checks...'}
              {validationStatus === 'passed' && 'All critical criteria passed - Ready for Go-Live'}
              {validationStatus === 'failed' && 'Critical criteria failed - Go-Live blocked'}
            </span>
          </div>
          {validationStatus === 'passed' && (
            <Badge variant="default" className="bg-green-600">READY</Badge>
          )}
          {validationStatus === 'failed' && (
            <Badge variant="destructive">BLOCKED</Badge>
          )}
        </AlertDescription>
      </Alert>

      {/* Score Overview */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Critical Requirements</CardTitle>
            <CardDescription>{passedCritical} / {criticalCriteria.length} passed</CardDescription>
          </CardHeader>
          <CardContent>
            <Progress value={(passedCritical / criticalCriteria.length) * 100} className="h-2" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Warning Checks</CardTitle>
            <CardDescription>{passedWarning} / {warningCriteria.length} passed</CardDescription>
          </CardHeader>
          <CardContent>
            <Progress value={(passedWarning / warningCriteria.length) * 100} className="h-2" />
          </CardContent>
        </Card>
      </div>

      {/* Validation Criteria */}
      <Card>
        <CardHeader>
          <CardTitle>Validation Criteria</CardTitle>
          <CardDescription>Real-time compliance and readiness checks</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Critical Criteria */}
          <div>
            <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-destructive" />
              Critical Requirements
            </h3>
            <div className="space-y-2">
              {criticalCriteria.map((criterion) => (
                <div key={criterion.key} className="flex items-center justify-between p-3 border rounded-lg">
                  <div className="flex items-center gap-3">
                    {criterion.status === 'pass' && <ShieldCheck className="h-5 w-5 text-green-600" />}
                    {criterion.status === 'fail' && <AlertTriangle className="h-5 w-5 text-destructive" />}
                    {criterion.status === 'checking' && <RefreshCw className="h-5 w-5 animate-spin text-muted-foreground" />}
                    <div>
                      <p className="font-medium">{criterion.label}</p>
                      <p className="text-sm text-muted-foreground">
                        Required: {criterion.required} | Actual: {criterion.actual}
                      </p>
                    </div>
                  </div>
                  <Badge variant={criterion.status === 'pass' ? 'default' : criterion.status === 'fail' ? 'destructive' : 'secondary'}>
                    {criterion.status.toUpperCase()}
                  </Badge>
                </div>
              ))}
            </div>
          </div>

          <Separator />

          {/* Warning Criteria */}
          <div>
            <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-yellow-600" />
              Optional Checks
            </h3>
            <div className="space-y-2">
              {warningCriteria.map((criterion) => (
                <div key={criterion.key} className="flex items-center justify-between p-3 border rounded-lg">
                  <div className="flex items-center gap-3">
                    {criterion.status === 'pass' && <ShieldCheck className="h-5 w-5 text-green-600" />}
                    {criterion.status === 'fail' && <AlertTriangle className="h-5 w-5 text-yellow-600" />}
                    {criterion.status === 'checking' && <RefreshCw className="h-5 w-5 animate-spin text-muted-foreground" />}
                    <div>
                      <p className="font-medium">{criterion.label}</p>
                      <p className="text-sm text-muted-foreground">
                        Required: {criterion.required} | Actual: {criterion.actual}
                      </p>
                    </div>
                  </div>
                  <Badge variant={criterion.status === 'pass' ? 'default' : 'outline'}>
                    {criterion.status.toUpperCase()}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Action Buttons */}
      <Card>
        <CardHeader>
          <CardTitle>Actions</CardTitle>
          <CardDescription>Execute go-live operations</CardDescription>
        </CardHeader>
        <CardContent className="flex gap-3">
          <Button
            onClick={() => validateCriteria()}
            disabled={validating}
            variant="outline"
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${validating ? 'animate-spin' : ''}`} />
            Validate
          </Button>

          {!allCriticalPassed && (
            <Button
              onClick={() => resolveBlockers()}
              disabled={resolvingBlockers}
              variant="secondary"
            >
              <ShieldCheck className="h-4 w-4 mr-2" />
              {resolvingBlockers ? 'Resolving...' : 'Auto-Resolve Blockers'}
            </Button>
          )}

          <Button
            onClick={() => launchGoLive(false)}
            disabled={!canLaunch || loading}
            variant="default"
          >
            <Rocket className="h-4 w-4 mr-2" />
            {loading ? 'Launching...' : 'Launch Go-Live'}
          </Button>

          {validationStatus === 'failed' && (
            <Button
              onClick={() => launchGoLive(true)}
              disabled={loading}
              variant="destructive"
            >
              <AlertTriangle className="h-4 w-4 mr-2" />
              Force Launch (Override)
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Blocker Resolution Result */}
      {blockerResolution && (
        <Alert className="border-primary bg-primary/10">
          <AlertDescription>
            <p className="font-semibold">Auto-resolution completed</p>
            <p className="text-sm mt-1">
              Expected score increase: +{blockerResolution.expected_score_increase}%
            </p>
            {blockerResolution.actions_taken && (
              <ul className="text-sm mt-2 space-y-1">
                {blockerResolution.actions_taken.map((action: string, idx: number) => (
                  <li key={idx}>• {action}</li>
                ))}
              </ul>
            )}
          </AlertDescription>
        </Alert>
      )}

      {/* Go-Live Result */}
      {result && (
        <Card className={result.success ? 'border-green-500' : 'border-destructive'}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {result.success ? (
                <>
                  <ShieldCheck className="h-5 w-5 text-green-600" />
                  Go-Live Successful
                </>
              ) : (
                <>
                  <AlertTriangle className="h-5 w-5 text-destructive" />
                  Go-Live Failed
                </>
              )}
            </CardTitle>
            <CardDescription>{result.message}</CardDescription>
          </CardHeader>
          {result.metrics && (
            <CardContent>
              <div className="space-y-2">
                <p className="text-sm"><strong>Status:</strong> {result.status}</p>
                {result.metrics.hds_score !== undefined && (
                  <p className="text-sm"><strong>HDS Score:</strong> {result.metrics.hds_score}/100</p>
                )}
                {result.failures && result.failures.length > 0 && (
                  <div className="mt-4">
                    <p className="text-sm font-semibold mb-2">Failures:</p>
                    <ul className="space-y-1">
                      {result.failures.map((failure: any, idx: number) => (
                        <li key={idx} className="text-sm text-destructive">
                          • {failure.label}: {failure.actual} (required: {failure.required})
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </CardContent>
          )}
        </Card>
      )}

      {/* Rollback Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <Undo2 className="h-5 w-5" />
            Emergency Rollback
          </CardTitle>
          <CardDescription>Revert to pre-production state if issues occur</CardDescription>
        </CardHeader>
        <CardContent>
          <Alert className="border-destructive">
            <AlertDescription>
              <p className="text-sm font-semibold mb-2">Use only in case of critical production issues</p>
              <Button variant="destructive" size="sm" disabled>
                <Undo2 className="h-4 w-4 mr-2" />
                Rollback to PREPROD
              </Button>
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    </div>
  );
}
