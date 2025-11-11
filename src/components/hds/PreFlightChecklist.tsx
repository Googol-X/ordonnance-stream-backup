import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { CheckCircle2, XCircle, AlertCircle, Loader2 } from "lucide-react";

interface CheckItem {
  id: string;
  label: string;
  status: 'pass' | 'fail' | 'warning' | 'checking';
  required: boolean;
  message?: string;
  value?: string | number;
  threshold?: string | number;
}

interface PreFlightChecklistProps {
  checks: CheckItem[];
  loading?: boolean;
}

export function PreFlightChecklist({ checks, loading }: PreFlightChecklistProps) {
  const totalChecks = checks.length;
  const passedChecks = checks.filter(c => c.status === 'pass').length;
  const failedChecks = checks.filter(c => c.status === 'fail' && c.required).length;
  const warningChecks = checks.filter(c => c.status === 'warning').length;
  const progress = (passedChecks / totalChecks) * 100;

  const allCriticalPassed = failedChecks === 0;

  const getStatusIcon = (status: CheckItem['status']) => {
    switch (status) {
      case 'pass':
        return <CheckCircle2 className="h-5 w-5 text-green-500" />;
      case 'fail':
        return <XCircle className="h-5 w-5 text-red-500" />;
      case 'warning':
        return <AlertCircle className="h-5 w-5 text-yellow-500" />;
      case 'checking':
        return <Loader2 className="h-5 w-5 text-muted-foreground animate-spin" />;
    }
  };

  const getStatusBadge = (check: CheckItem) => {
    if (check.status === 'pass') {
      return <Badge variant="default" className="bg-green-500">Passed</Badge>;
    }
    if (check.status === 'fail') {
      return check.required ? 
        <Badge variant="destructive">Required</Badge> : 
        <Badge variant="outline">Failed</Badge>;
    }
    if (check.status === 'warning') {
      return <Badge variant="outline" className="border-yellow-500 text-yellow-500">Warning</Badge>;
    }
    return <Badge variant="secondary">Checking...</Badge>;
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span>Pre-Flight Checklist</span>
          {allCriticalPassed ? (
            <Badge variant="default" className="bg-green-500">Ready for Go-Live</Badge>
          ) : (
            <Badge variant="destructive">{failedChecks} Critical Issues</Badge>
          )}
        </CardTitle>
        <CardDescription>
          {passedChecks}/{totalChecks} checks passed
          {warningChecks > 0 && ` • ${warningChecks} warnings`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Progress Bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Overall Progress</span>
            <span className="font-medium">{Math.round(progress)}%</span>
          </div>
          <Progress value={progress} className="h-2" />
        </div>

        {/* Checklist Items */}
        <div className="space-y-3">
          {checks.map((check) => (
            <div 
              key={check.id}
              className="flex items-start gap-3 p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors"
            >
              <div className="mt-0.5">
                {getStatusIcon(check.status)}
              </div>
              
              <div className="flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium text-sm">{check.label}</p>
                  {getStatusBadge(check)}
                </div>
                
                {check.message && (
                  <p className="text-sm text-muted-foreground">{check.message}</p>
                )}
                
                {check.value !== undefined && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-muted-foreground">Current:</span>
                    <span className="font-mono font-medium">{check.value}</span>
                    {check.threshold !== undefined && (
                      <>
                        <span className="text-muted-foreground">/ Required:</span>
                        <span className="font-mono font-medium">{check.threshold}</span>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Summary */}
        {!loading && (
          <div className="pt-4 border-t">
            <div className="grid grid-cols-3 gap-4 text-center">
              <div>
                <div className="text-2xl font-bold text-green-500">{passedChecks}</div>
                <div className="text-xs text-muted-foreground">Passed</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-red-500">{failedChecks}</div>
                <div className="text-xs text-muted-foreground">Failed</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-yellow-500">{warningChecks}</div>
                <div className="text-xs text-muted-foreground">Warnings</div>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
