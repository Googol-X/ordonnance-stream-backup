import { useState } from "react";
import { useHDSRestore } from "@/hooks/useHDSRestore";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, CheckCircle2, Clock, XCircle, RefreshCw, ArrowLeft } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useNavigate } from "react-router-dom";

export default function HDSRestore() {
  const navigate = useNavigate();
  const { loading, progress, currentStep, steps, result, startRestore } = useHDSRestore();
  const [startTime, setStartTime] = useState<Date | null>(null);

  const handleStart = async () => {
    setStartTime(new Date());
    await startRestore();
  };

  const getStepIcon = (status: string) => {
    switch (status) {
      case 'completed':
        return <CheckCircle2 className="h-5 w-5 text-green-500" />;
      case 'failed':
        return <XCircle className="h-5 w-5 text-red-500" />;
      case 'running':
        return <RefreshCw className="h-5 w-5 text-blue-500 animate-spin" />;
      default:
        return <Clock className="h-5 w-5 text-muted-foreground" />;
    }
  };

  const getStepBadge = (status: string) => {
    switch (status) {
      case 'completed':
        return <Badge variant="default" className="bg-green-500">Completed</Badge>;
      case 'failed':
        return <Badge variant="destructive">Failed</Badge>;
      case 'running':
        return <Badge variant="secondary">Running</Badge>;
      default:
        return <Badge variant="outline">Pending</Badge>;
    }
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center gap-4 mb-6">
        <Button variant="ghost" size="icon" onClick={() => navigate('/hds-monitoring')}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-3xl font-bold">HDS Compliance Restoration</h1>
          <p className="text-muted-foreground">Restore HDS compliance after system rollback</p>
        </div>
      </div>

      <Alert>
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription>
          This process will restore HDS compliance by resetting the system to PREPROD state,
          generating a new compliance report, and cleaning up rollback alerts.
        </AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle>Restoration Process</CardTitle>
          <CardDescription>
            Automatic restoration of HDS compliance after rollback
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {!loading && !result && (
            <div className="space-y-4">
              <div className="text-sm text-muted-foreground space-y-2">
                <p><strong>This process will:</strong></p>
                <ul className="list-disc list-inside space-y-1 ml-4">
                  <li>Check for rollback alerts in the system</li>
                  <li>Verify environment variables</li>
                  <li>Reset system configuration to PREPROD</li>
                  <li>Generate a new HDS compliance report</li>
                  <li>Clean up old rollback alerts</li>
                  <li>Create a success notification</li>
                  <li>Log the restoration in audit trail</li>
                </ul>
              </div>
              <Button 
                onClick={handleStart} 
                className="w-full"
                size="lg"
              >
                <RefreshCw className="mr-2 h-5 w-5" />
                Start HDS Restoration
              </Button>
            </div>
          )}

          {loading && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium">{currentStep}</span>
                  <span className="text-muted-foreground">{progress}%</span>
                </div>
                <Progress value={progress} className="h-2" />
              </div>

              {steps.length > 0 && (
                <div className="space-y-3 mt-6">
                  {steps.map((step, index) => (
                    <div key={index} className="flex items-start gap-3 p-3 rounded-lg border bg-card">
                      <div className="mt-0.5">
                        {getStepIcon(step.status)}
                      </div>
                      <div className="flex-1 space-y-1">
                        <div className="flex items-center justify-between">
                          <p className="font-medium text-sm">{step.message}</p>
                          {getStepBadge(step.status)}
                        </div>
                        {step.details && (
                          <p className="text-xs text-muted-foreground">
                            {JSON.stringify(step.details)}
                          </p>
                        )}
                        <p className="text-xs text-muted-foreground">
                          {new Date(step.timestamp).toLocaleTimeString()}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {result && (
            <div className="space-y-6">
              <Alert className={result.success ? "border-green-500" : "border-red-500"}>
                {result.success ? (
                  <CheckCircle2 className="h-4 w-4 text-green-500" />
                ) : (
                  <XCircle className="h-4 w-4 text-red-500" />
                )}
                <AlertDescription className="font-medium">
                  {result.message}
                </AlertDescription>
              </Alert>

              {result.summary && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <Card>
                    <CardContent className="pt-6">
                      <div className="text-2xl font-bold text-primary">
                        {result.summary.hds_score}
                      </div>
                      <p className="text-xs text-muted-foreground">HDS Score</p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="pt-6">
                      <div className="text-2xl font-bold text-primary">
                        {result.summary.alerts_resolved}
                      </div>
                      <p className="text-xs text-muted-foreground">Alerts Resolved</p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="pt-6">
                      <div className="text-2xl font-bold text-primary">
                        {result.summary.steps_completed}/{result.summary.total_steps}
                      </div>
                      <p className="text-xs text-muted-foreground">Steps</p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="pt-6">
                      <div className="text-2xl font-bold text-primary">
                        {Math.round(result.summary.duration_ms / 1000)}s
                      </div>
                      <p className="text-xs text-muted-foreground">Duration</p>
                    </CardContent>
                  </Card>
                </div>
              )}

              {result.next_steps && result.next_steps.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-semibold text-sm">Next Steps:</h3>
                  <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground ml-4">
                    {result.next_steps.map((step, index) => (
                      <li key={index}>{step}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex gap-3">
                <Button 
                  onClick={() => navigate('/hds-monitoring')}
                  className="flex-1"
                >
                  View Monitoring
                </Button>
                <Button 
                  onClick={() => navigate('/hds-go-live')}
                  variant="outline"
                  className="flex-1"
                >
                  Go to Go Live
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {steps.length > 0 && result && (
        <Card>
          <CardHeader>
            <CardTitle>Detailed Steps</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {steps.map((step, index) => (
                <div key={index} className="flex items-start gap-3 p-3 rounded-lg border">
                  <div className="mt-0.5">
                    {getStepIcon(step.status)}
                  </div>
                  <div className="flex-1 space-y-1">
                    <div className="flex items-center justify-between">
                      <p className="font-medium text-sm">{step.message}</p>
                      {getStepBadge(step.status)}
                    </div>
                    {step.details && (
                      <pre className="text-xs text-muted-foreground bg-muted p-2 rounded">
                        {JSON.stringify(step.details, null, 2)}
                      </pre>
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
