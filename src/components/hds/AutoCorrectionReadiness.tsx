import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { 
  CheckCircle2, 
  XCircle, 
  Loader2, 
  Shield, 
  AlertTriangle,
  Database,
  Activity
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

interface ReadinessCheck {
  name: string;
  status: 'pass' | 'fail' | 'warning' | 'checking';
  message: string;
  icon: typeof CheckCircle2;
  required: boolean;
}

export function AutoCorrectionReadiness() {
  const [checks, setChecks] = useState<ReadinessCheck[]>([]);
  const [loading, setLoading] = useState(true);
  const [overallReady, setOverallReady] = useState(false);

  useEffect(() => {
    performReadinessChecks();
  }, []);

  const performReadinessChecks = async () => {
    setLoading(true);
    const checkResults: ReadinessCheck[] = [];

    try {
      // Check 1: Authentication
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        checkResults.push({
          name: "Authentication",
          status: 'fail',
          message: "User not authenticated",
          icon: Shield,
          required: true
        });
        setChecks(checkResults);
        setLoading(false);
        return;
      }

      // Check 2: Admin Role
      const { data: roleData } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id)
        .eq('role', 'admin')
        .maybeSingle();

      checkResults.push({
        name: "Admin Role",
        status: roleData ? 'pass' : 'fail',
        message: roleData ? "Admin privileges confirmed" : "Admin role required",
        icon: Shield,
        required: true
      });

      // Check 3: Environment is PREPROD
      const { data: envConfig } = await supabase
        .from('system_config')
        .select('config_value')
        .eq('config_key', 'ENVIRONMENT')
        .single();

      const isPreprod = envConfig?.config_value === 'PREPROD';
      checkResults.push({
        name: "Environment",
        status: isPreprod ? 'pass' : 'fail',
        message: isPreprod 
          ? "PREPROD environment detected" 
          : `Current: ${envConfig?.config_value || 'Unknown'} (must be PREPROD)`,
        icon: Activity,
        required: true
      });

      // Check 4: No Critical Alerts
      const { data: criticalAlerts, count } = await supabase
        .from('production_alerts')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'ACTIVE')
        .eq('severity', 'CRITICAL');

      const alertCount = count || 0;
      checkResults.push({
        name: "Critical Alerts",
        status: alertCount === 0 ? 'pass' : 'fail',
        message: alertCount === 0 
          ? "No active critical alerts" 
          : `${alertCount} critical alert(s) must be resolved`,
        icon: AlertTriangle,
        required: true
      });

      // Check 5: MFA Status (optional check - we check user metadata)
      try {
        const { data: userData } = await supabase.auth.admin.getUserById(user.id);
        const mfaEnabled = userData?.user?.app_metadata?.mfa_enabled || false;
        
        checkResults.push({
          name: "Multi-Factor Auth",
          status: mfaEnabled ? 'pass' : 'warning',
          message: mfaEnabled 
            ? "MFA enabled for admin account" 
            : "MFA not enabled (recommended but not blocking)",
          icon: Shield,
          required: false
        });
      } catch (error) {
        // If we can't check MFA (not enough permissions), show warning
        checkResults.push({
          name: "Multi-Factor Auth",
          status: 'warning',
          message: "Cannot verify MFA status - check manually",
          icon: Shield,
          required: false
        });
      }

      // Check 6: System Health (check circuit breakers)
      const { data: openBreakers, count: breakerCount } = await supabase
        .from('circuit_breaker_state')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'OPEN');

      const hasOpenBreakers = (breakerCount || 0) > 0;
      checkResults.push({
        name: "Circuit Breakers",
        status: hasOpenBreakers ? 'warning' : 'pass',
        message: hasOpenBreakers 
          ? `${breakerCount} circuit breaker(s) open` 
          : "All circuit breakers operational",
        icon: Activity,
        required: false
      });

      // Check 7: Recent Backup (we check for recent preprod reports as proxy)
      const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { data: recentReports } = await supabase
        .from('preprod_reports')
        .select('created_at_utc')
        .gte('created_at_utc', oneDayAgo)
        .limit(1);

      const hasRecentActivity = recentReports && recentReports.length > 0;
      checkResults.push({
        name: "Recent Activity",
        status: hasRecentActivity ? 'pass' : 'warning',
        message: hasRecentActivity 
          ? "Recent system activity detected" 
          : "No recent activity (backup recommended)",
        icon: Database,
        required: false
      });

      setChecks(checkResults);

      // Determine if system is ready (all required checks must pass)
      const allRequiredPass = checkResults
        .filter(c => c.required)
        .every(c => c.status === 'pass');
      
      setOverallReady(allRequiredPass);

    } catch (error) {
      console.error('Error performing readiness checks:', error);
      checkResults.push({
        name: "System Check",
        status: 'fail',
        message: "Error performing readiness checks",
        icon: XCircle,
        required: true
      });
      setChecks(checkResults);
    } finally {
      setLoading(false);
    }
  };

  const getStatusIcon = (status: ReadinessCheck['status']) => {
    switch (status) {
      case 'pass':
        return <CheckCircle2 className="h-5 w-5 text-green-500" />;
      case 'fail':
        return <XCircle className="h-5 w-5 text-destructive" />;
      case 'warning':
        return <AlertTriangle className="h-5 w-5 text-yellow-500" />;
      case 'checking':
        return <Loader2 className="h-5 w-5 text-muted-foreground animate-spin" />;
    }
  };

  const getStatusBadge = (status: ReadinessCheck['status']) => {
    switch (status) {
      case 'pass':
        return <Badge className="bg-green-500">Ready</Badge>;
      case 'fail':
        return <Badge variant="destructive">Blocked</Badge>;
      case 'warning':
        return <Badge variant="outline" className="border-yellow-500 text-yellow-500">Warning</Badge>;
      case 'checking':
        return <Badge variant="secondary">Checking...</Badge>;
    }
  };

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Loader2 className="h-5 w-5 animate-spin" />
            Checking System Readiness...
          </CardTitle>
        </CardHeader>
      </Card>
    );
  }

  const requiredChecks = checks.filter(c => c.required);
  const optionalChecks = checks.filter(c => !c.required);
  const failedRequired = requiredChecks.filter(c => c.status === 'fail').length;
  const warnings = checks.filter(c => c.status === 'warning').length;

  return (
    <div className="space-y-4">
      {/* Overall Status Banner */}
      <Alert variant={overallReady ? "default" : "destructive"}>
        <div className="flex items-center justify-between w-full">
          <div className="flex items-center gap-3">
            {overallReady ? (
              <CheckCircle2 className="h-5 w-5 text-green-500" />
            ) : (
              <XCircle className="h-5 w-5" />
            )}
            <AlertDescription className="font-semibold m-0">
              {overallReady 
                ? "✅ System Ready for Auto-Correction" 
                : `❌ System Not Ready - ${failedRequired} blocking issue(s)`}
              {warnings > 0 && ` (${warnings} warning${warnings > 1 ? 's' : ''})`}
            </AlertDescription>
          </div>
          <Badge 
            variant={overallReady ? "default" : "destructive"}
            className="text-sm"
          >
            {overallReady ? "GO" : "NO GO"}
          </Badge>
        </div>
      </Alert>

      {/* Detailed Checks */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Pre-Flight Checks
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Required Checks */}
          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-muted-foreground">
              Required Checks
            </h4>
            {requiredChecks.map((check, index) => {
              const Icon = check.icon;
              return (
                <div
                  key={index}
                  className="flex items-center justify-between p-3 bg-muted/30 rounded-lg border border-border/50"
                >
                  <div className="flex items-center gap-3">
                    {getStatusIcon(check.status)}
                    <Icon className="h-4 w-4 text-muted-foreground" />
                    <div>
                      <div className="font-medium text-sm">{check.name}</div>
                      <div className="text-xs text-muted-foreground">{check.message}</div>
                    </div>
                  </div>
                  {getStatusBadge(check.status)}
                </div>
              );
            })}
          </div>

          {/* Optional Checks */}
          {optionalChecks.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-muted-foreground">
                Optional Checks
              </h4>
              {optionalChecks.map((check, index) => {
                const Icon = check.icon;
                return (
                  <div
                    key={index}
                    className="flex items-center justify-between p-3 bg-muted/30 rounded-lg border border-border/50"
                  >
                    <div className="flex items-center gap-3">
                      {getStatusIcon(check.status)}
                      <Icon className="h-4 w-4 text-muted-foreground" />
                      <div>
                        <div className="font-medium text-sm">{check.name}</div>
                        <div className="text-xs text-muted-foreground">{check.message}</div>
                      </div>
                    </div>
                    {getStatusBadge(check.status)}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
