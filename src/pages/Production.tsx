import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useProduction } from "@/hooks/useProduction";
import { 
  Server, Shield, AlertTriangle, CheckCircle2, XCircle, 
  RefreshCw, Power, ArrowLeft, Loader2, Bell, Activity, Clock 
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";

export default function Production() {
  const {
    loading,
    error,
    config,
    circuitBreakers,
    alerts,
    environment,
    refreshData,
    checkSecrets,
    monitorCircuitBreakers,
    switchEnvironment,
    acknowledgeAlert,
    resetCircuitBreaker,
  } = useProduction();

  const { toast } = useToast();
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [secretsCheck, setSecretsCheck] = useState<any>(null);

  const handleCheckSecrets = async () => {
    setActionLoading('secrets');
    try {
      const result = await checkSecrets('PRODUCTION');
      setSecretsCheck(result);
      toast({
        title: result.all_valid ? "Secrets Valid" : "Secrets Invalid",
        description: result.all_valid 
          ? "All production secrets are configured correctly"
          : `${result.critical_issues} critical issues found`,
        variant: result.all_valid ? "default" : "destructive"
      });
    } catch (err: any) {
      toast({
        title: "Error",
        description: err.message,
        variant: "destructive"
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleMonitorBreakers = async () => {
    setActionLoading('monitor');
    try {
      const result = await monitorCircuitBreakers();
      toast({
        title: "Circuit Breakers Checked",
        description: result.any_breaker_open 
          ? "Some circuit breakers are OPEN - system degraded"
          : "All circuit breakers closed - system healthy"
      });
    } catch (err: any) {
      toast({
        title: "Error",
        description: err.message,
        variant: "destructive"
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleSwitchToProd = async () => {
    if (!confirm('Switch to PRODUCTION environment? This will enable live notifications and processing.')) {
      return;
    }

    setActionLoading('switch-prod');
    try {
      const result = await switchEnvironment('PRODUCTION');
      toast({
        title: "Environment Switched",
        description: result.message,
      });
    } catch (err: any) {
      toast({
        title: "Switch Failed",
        description: err.message,
        variant: "destructive"
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleRollbackToPreprod = async () => {
    if (!confirm('Rollback to PREPROD environment? This will disable live operations.')) {
      return;
    }

    setActionLoading('rollback');
    try {
      const result = await switchEnvironment('PREPROD');
      toast({
        title: "Rollback Complete",
        description: result.message,
      });
    } catch (err: any) {
      toast({
        title: "Rollback Failed",
        description: err.message,
        variant: "destructive"
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleAcknowledgeAlert = async (alertId: string) => {
    try {
      await acknowledgeAlert(alertId);
      toast({
        title: "Alert Acknowledged",
        description: "Alert has been marked as acknowledged"
      });
    } catch (err: any) {
      toast({
        title: "Error",
        description: err.message,
        variant: "destructive"
      });
    }
  };

  const handleResetBreaker = async (breakerName: string) => {
    if (!confirm(`Reset circuit breaker "${breakerName}"?`)) {
      return;
    }

    try {
      await resetCircuitBreaker(breakerName);
      toast({
        title: "Circuit Breaker Reset",
        description: `${breakerName} has been reset to CLOSED state`
      });
    } catch (err: any) {
      toast({
        title: "Error",
        description: err.message,
        variant: "destructive"
      });
    }
  };

  const getEnvironmentBadge = () => {
    if (environment === 'PRODUCTION') {
      return <Badge className="bg-red-500 text-white">🔴 PRODUCTION</Badge>;
    }
    return <Badge className="bg-yellow-500 text-white">🟡 PREPROD</Badge>;
  };

  const getBreakerStatusIcon = (status: string) => {
    switch (status) {
      case 'CLOSED':
        return <CheckCircle2 className="h-5 w-5 text-green-500" />;
      case 'OPEN':
        return <XCircle className="h-5 w-5 text-red-500" />;
      case 'HALF_OPEN':
        return <AlertTriangle className="h-5 w-5 text-yellow-500" />;
      default:
        return null;
    }
  };

  const getSeverityBadge = (severity: string) => {
    switch (severity) {
      case 'CRITICAL':
        return <Badge variant="destructive">Critical</Badge>;
      case 'WARNING':
        return <Badge className="bg-yellow-500">Warning</Badge>;
      case 'INFO':
        return <Badge variant="outline">Info</Badge>;
      default:
        return <Badge>{severity}</Badge>;
    }
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Production Management</h1>
          <p className="text-muted-foreground mt-2">
            Phase 1: Environment Configuration & Circuit Breakers
          </p>
        </div>
        <div className="flex items-center gap-3">
          {getEnvironmentBadge()}
          <Button
            onClick={refreshData}
            disabled={loading}
            variant="outline"
            size="sm"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Error</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Active Alerts */}
      {alerts.length > 0 && (
        <Card className="border-2 border-red-500">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-red-500">
              <Bell className="h-5 w-5" />
              Active Alerts ({alerts.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {alerts.map((alert) => (
              <div key={alert.alert_id} className="flex items-center justify-between p-3 bg-muted rounded-lg">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    {getSeverityBadge(alert.severity)}
                    <span className="text-sm font-medium">{alert.alert_type}</span>
                  </div>
                  <p className="text-sm text-muted-foreground">{alert.message}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {new Date(alert.created_at_utc).toLocaleString()}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleAcknowledgeAlert(alert.alert_id)}
                >
                  Acknowledge
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Environment Control */}
      <div className="grid grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5" />
              Secrets Validation
            </CardTitle>
            <CardDescription>Check production secrets configuration</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Button
              onClick={handleCheckSecrets}
              disabled={actionLoading === 'secrets'}
              className="w-full"
            >
              {actionLoading === 'secrets' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Checking...
                </>
              ) : (
                <>
                  <Shield className="h-4 w-4 mr-2" />
                  Check Secrets
                </>
              )}
            </Button>

            {secretsCheck && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Status:</span>
                  <Badge variant={secretsCheck.all_valid ? "default" : "destructive"}>
                    {secretsCheck.status}
                  </Badge>
                </div>
                {secretsCheck.critical_issues > 0 && (
                  <Alert variant="destructive">
                    <AlertDescription>
                      {secretsCheck.critical_issues} critical secret(s) missing or invalid
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-5 w-5" />
              Circuit Breakers
            </CardTitle>
            <CardDescription>Monitor system health indicators</CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              onClick={handleMonitorBreakers}
              disabled={actionLoading === 'monitor'}
              className="w-full"
            >
              {actionLoading === 'monitor' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Monitoring...
                </>
              ) : (
                <>
                  <Activity className="h-4 w-4 mr-2" />
                  Run Monitor
                </>
              )}
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Circuit Breakers Status */}
      <Card>
        <CardHeader>
          <CardTitle>Circuit Breakers Status</CardTitle>
          <CardDescription>System degradation indicators</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {circuitBreakers.map((breaker) => (
              <div key={breaker.breaker_id} className="flex items-center justify-between p-3 bg-muted rounded-lg">
                <div className="flex items-center gap-3">
                  {getBreakerStatusIcon(breaker.status)}
                  <div>
                    <div className="font-medium">{breaker.breaker_name}</div>
                    <div className="text-sm text-muted-foreground">
                      Failures: {breaker.failure_count} / {breaker.threshold_failures}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={breaker.status === 'OPEN' ? 'destructive' : 'outline'}>
                    {breaker.status}
                  </Badge>
                  {breaker.status === 'OPEN' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleResetBreaker(breaker.breaker_name)}
                    >
                      Reset
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Automated RGPD Jobs */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5" />
            Automated Jobs (RGPD)
          </CardTitle>
          <CardDescription>Scheduled purges and cleanup tasks</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
              <div>
                <div className="font-medium">Daily RGPD Purge</div>
                <div className="text-sm text-muted-foreground">
                  Purges sensitive data older than 30 days
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="outline">03:00 UTC</Badge>
                <Badge className="bg-green-500">Active</Badge>
              </div>
            </div>
            <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
              <div>
                <div className="font-medium">Weekly Realtime Cleanup</div>
                <div className="text-sm text-muted-foreground">
                  Cleans realtime_ingestions older than 72h
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="outline">Sunday 02:00 UTC</Badge>
                <Badge className="bg-green-500">Active</Badge>
              </div>
            </div>
          </div>
          <Alert className="mt-4">
            <AlertDescription>
              ℹ️ Automated jobs configured via pg_cron. Check logs in pipeline_events for execution history.
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>

      {/* Environment Switch */}
      <Card className="border-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Server className="h-5 w-5" />
            Environment Control
          </CardTitle>
          <CardDescription>Switch between PREPROD and PRODUCTION</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            {environment !== 'PRODUCTION' && (
              <Button
                onClick={handleSwitchToProd}
                disabled={actionLoading === 'switch-prod'}
                size="lg"
                className="bg-red-500 hover:bg-red-600"
              >
                {actionLoading === 'switch-prod' ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin mr-2" />
                    Switching...
                  </>
                ) : (
                  <>
                    <Power className="h-5 w-5 mr-2" />
                    Switch to PRODUCTION
                  </>
                )}
              </Button>
            )}

            {environment === 'PRODUCTION' && (
              <Button
                onClick={handleRollbackToPreprod}
                disabled={actionLoading === 'rollback'}
                size="lg"
                variant="outline"
                className="border-2"
              >
                {actionLoading === 'rollback' ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin mr-2" />
                    Rolling back...
                  </>
                ) : (
                  <>
                    <ArrowLeft className="h-5 w-5 mr-2" />
                    Rollback to PREPROD
                  </>
                )}
              </Button>
            )}
          </div>

          <Alert>
            <AlertDescription>
              <strong>Current Environment:</strong> {environment}
              <br />
              <strong>Notifications:</strong> {config.find(c => c.config_key === 'NOTIF_DRY_RUN')?.config_value === 'true' ? 'DRY RUN' : 'LIVE'}
              <br />
              <strong>Log Level:</strong> {config.find(c => c.config_key === 'LOG_LEVEL')?.config_value || 'INFO'}
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>

      {/* System Configuration */}
      <Card>
        <CardHeader>
          <CardTitle>System Configuration</CardTitle>
          <CardDescription>Current system settings</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {config.map((item) => (
              <div key={item.config_id} className="flex items-center justify-between p-2 bg-muted rounded">
                <div>
                  <div className="font-medium text-sm">{item.config_key}</div>
                  {item.description && (
                    <div className="text-xs text-muted-foreground">{item.description}</div>
                  )}
                </div>
                <Badge variant="outline">{item.config_value}</Badge>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
