import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, AlertCircle, Loader2, Clock } from "lucide-react";

interface AutoCorrectionStep {
  success: boolean;
  step: string;
  status: 'running' | 'completed' | 'failed';
  message: string;
  details?: any;
  timestamp: string;
}

interface AutoCorrectionProgressProps {
  progress: number;
  currentStep: string;
  steps: AutoCorrectionStep[];
  startTime?: Date;
}

const stepLabels: Record<string, string> = {
  preflight: '🔍 Preflight Checks',
  e2e_tests: '🧪 E2E Tests',
  hds_report: '📊 HDS Report',
  production_switch: '🚀 Production Switch',
  archive: '📦 Archive Certification'
};

export function AutoCorrectionProgress({
  progress,
  currentStep,
  steps,
  startTime
}: AutoCorrectionProgressProps) {
  const elapsed = startTime ? Math.floor((Date.now() - startTime.getTime()) / 1000) : 0;
  const minutes = Math.floor(elapsed / 60);
  const seconds = elapsed % 60;

  return (
    <Card className="border-border/50">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg">Progression</CardTitle>
          {startTime && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Clock className="h-4 w-4" />
              <span>{minutes}m {seconds}s</span>
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">{currentStep}</span>
            <span className="font-medium">{progress}%</span>
          </div>
          <Progress value={progress} className="h-2" />
        </div>

        <div className="space-y-3 max-h-[400px] overflow-y-auto">
          {steps.map((step, index) => (
            <div
              key={index}
              className="flex items-start gap-3 p-3 rounded-lg bg-muted/30 border border-border/50"
            >
              <div className="mt-0.5">
                {step.status === 'completed' && (
                  <CheckCircle2 className="h-5 w-5 text-green-500" />
                )}
                {step.status === 'running' && (
                  <Loader2 className="h-5 w-5 text-blue-500 animate-spin" />
                )}
                {step.status === 'failed' && (
                  <AlertCircle className="h-5 w-5 text-destructive" />
                )}
              </div>

              <div className="flex-1 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-sm">
                    {stepLabels[step.step] || step.step}
                  </span>
                  <Badge
                    variant={
                      step.status === 'completed'
                        ? 'default'
                        : step.status === 'failed'
                        ? 'destructive'
                        : 'secondary'
                    }
                    className="text-xs"
                  >
                    {step.status}
                  </Badge>
                </div>
                
                <p className="text-sm text-muted-foreground">{step.message}</p>

                {step.details && (
                  <div className="mt-2 text-xs text-muted-foreground space-y-1">
                    {Object.entries(step.details).map(([key, value]) => (
                      <div key={key} className="flex items-center gap-2">
                        <span className="text-foreground/60">{key}:</span>
                        <span className="font-mono">{JSON.stringify(value)}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="text-xs text-muted-foreground">
                  {new Date(step.timestamp).toLocaleTimeString()}
                </div>
              </div>
            </div>
          ))}
        </div>

        {steps.length === 0 && (
          <div className="text-center py-8 text-muted-foreground text-sm">
            Waiting for auto-correction to start...
          </div>
        )}
      </CardContent>
    </Card>
  );
}
