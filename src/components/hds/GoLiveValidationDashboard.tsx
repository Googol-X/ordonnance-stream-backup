import { CheckCircle, XCircle, Loader2, Rocket, RefreshCw } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface ValidationCriterion {
  key: string;
  label: string;
  required: number | string;
  actual: number | string;
  status: 'pass' | 'fail' | 'checking';
  severity: 'critical' | 'warning';
}

interface GoLiveValidationDashboardProps {
  criteria: ValidationCriterion[];
  loading: boolean;
  validating: boolean;
  onRefresh: () => void;
  onLaunch: () => void;
}

export function GoLiveValidationDashboard({
  criteria,
  loading,
  validating,
  onRefresh,
  onLaunch
}: GoLiveValidationDashboardProps) {
  const allPassed = criteria.every(c => c.status === 'pass');
  const criticalFailures = criteria.filter(c => c.status === 'fail' && c.severity === 'critical');
  const warningFailures = criteria.filter(c => c.status === 'fail' && c.severity === 'warning');
  const isChecking = criteria.some(c => c.status === 'checking');

  const getStatusIcon = (status: ValidationCriterion['status']) => {
    if (status === 'pass') return <CheckCircle className="h-5 w-5 text-green-500" />;
    if (status === 'fail') return <XCircle className="h-5 w-5 text-destructive" />;
    return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />;
  };

  const getStatusBadge = (status: ValidationCriterion['status']) => {
    if (status === 'pass') return <Badge variant="default">PASS</Badge>;
    if (status === 'fail') return <Badge variant="destructive">FAIL</Badge>;
    return <Badge variant="outline">Checking...</Badge>;
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>🎯 Go Live Validation Criteria</CardTitle>
            <CardDescription>
              All criteria must pass before production activation
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={validating}
          >
            <RefreshCw className={`mr-2 h-4 w-4 ${validating ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Overall Status Banner */}
        <div className={`p-4 rounded-lg border-2 ${
          allPassed && !isChecking
            ? 'bg-green-50 border-green-200 dark:bg-green-950 dark:border-green-800'
            : 'bg-muted border-border'
        }`}>
          <div className="flex items-center justify-between">
            <div>
              <div className="font-bold text-lg">
                {isChecking ? (
                  <>
                    <Loader2 className="inline mr-2 h-5 w-5 animate-spin" />
                    Validating criteria...
                  </>
                ) : allPassed ? (
                  <>✅ Ready for Go Live</>
                ) : (
                  <>❌ {criticalFailures.length} Critical Failure{criticalFailures.length !== 1 ? 's' : ''}</>
                )}
              </div>
              <div className="text-sm text-muted-foreground mt-1">
                {isChecking 
                  ? 'Please wait while we validate all criteria'
                  : allPassed 
                    ? 'All validation criteria passed - system ready for production'
                    : 'Fix critical failures before launching Go Live'}
              </div>
              {warningFailures.length > 0 && !isChecking && (
                <div className="text-sm text-yellow-600 dark:text-yellow-400 mt-1">
                  ⚠️ {warningFailures.length} warning{warningFailures.length !== 1 ? 's' : ''} (non-blocking)
                </div>
              )}
            </div>
            
            <Button
              size="lg"
              disabled={!allPassed || loading || isChecking}
              onClick={onLaunch}
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                  Launching...
                </>
              ) : (
                <>
                  <Rocket className="mr-2 h-5 w-5" />
                  Launch Go Live
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Criteria List */}
        <div className="space-y-3">
          <h3 className="font-semibold text-sm text-muted-foreground">Validation Checks</h3>
          
          {/* Critical Checks */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-muted-foreground">Critical Requirements</div>
            {criteria.filter(c => c.severity === 'critical').map(criterion => (
              <div
                key={criterion.key}
                className="flex items-center justify-between p-3 border rounded-lg bg-card hover:bg-accent/50 transition-colors"
              >
                <div className="flex items-center gap-3">
                  {getStatusIcon(criterion.status)}
                  
                  <div>
                    <div className="font-medium">{criterion.label}</div>
                    <div className="text-sm text-muted-foreground">
                      Required: <span className="font-mono">{criterion.required}</span> | 
                      Actual: <span className="font-mono">{criterion.actual}</span>
                    </div>
                  </div>
                </div>
                
                {getStatusBadge(criterion.status)}
              </div>
            ))}
          </div>

          {/* Warning Checks */}
          {criteria.filter(c => c.severity === 'warning').length > 0 && (
            <div className="space-y-2 pt-2">
              <div className="text-xs font-medium text-muted-foreground">Optional Checks</div>
              {criteria.filter(c => c.severity === 'warning').map(criterion => (
                <div
                  key={criterion.key}
                  className="flex items-center justify-between p-3 border rounded-lg bg-card hover:bg-accent/50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    {getStatusIcon(criterion.status)}
                    
                    <div>
                      <div className="font-medium">{criterion.label}</div>
                      <div className="text-sm text-muted-foreground">
                        Recommended: <span className="font-mono">{criterion.required}</span> | 
                        Actual: <span className="font-mono">{criterion.actual}</span>
                      </div>
                    </div>
                  </div>
                  
                  {getStatusBadge(criterion.status)}
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
