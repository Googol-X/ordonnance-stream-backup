import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PreFlightChecklist } from "@/components/hds/PreFlightChecklist";
import { usePreFlightChecks } from "@/hooks/usePreFlightChecks";
import { useNavigate } from "react-router-dom";
import { RefreshCw, Rocket, AlertTriangle, CheckCircle } from "lucide-react";
import { toast } from "sonner";

export default function PreFlightDashboard() {
  const navigate = useNavigate();
  const { checks, loading, canGoLive, refresh } = usePreFlightChecks();

  const handleRefresh = () => {
    toast.info("Refreshing pre-flight checks...");
    refresh();
  };

  const handleProceedToGoLive = () => {
    if (canGoLive) {
      navigate('/hds-auto-correction');
    } else {
      toast.error("Critical checks must pass before go-live");
    }
  };

  return (
    <div className="container mx-auto py-8 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Rocket className="h-8 w-8" />
            Pre-Flight Dashboard
          </h1>
          <p className="text-muted-foreground mt-1">
            Verify all requirements before production go-live
          </p>
        </div>
        <Button
          variant="outline"
          onClick={handleRefresh}
          disabled={loading}
        >
          <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
          Refresh Checks
        </Button>
      </div>

      {/* Status Banner */}
      <Card className={canGoLive ? 'border-green-500 bg-green-50 dark:bg-green-950' : 'border-yellow-500 bg-yellow-50 dark:bg-yellow-950'}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {canGoLive ? (
              <>
                <CheckCircle className="h-6 w-6 text-green-500" />
                Ready for Production
              </>
            ) : (
              <>
                <AlertTriangle className="h-6 w-6 text-yellow-500" />
                Not Ready for Go-Live
              </>
            )}
          </CardTitle>
          <CardDescription>
            {canGoLive 
              ? "All critical checks have passed. You can proceed to production activation."
              : "Some critical checks have not passed. Please resolve issues before proceeding."
            }
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            onClick={handleProceedToGoLive}
            disabled={!canGoLive || loading}
            size="lg"
            className="w-full sm:w-auto"
          >
            <Rocket className="h-4 w-4 mr-2" />
            {canGoLive ? "Proceed to Go-Live" : "Resolve Issues First"}
          </Button>
        </CardContent>
      </Card>

      {/* Checklist */}
      <PreFlightChecklist checks={checks} loading={loading} />

      {/* Quick Actions */}
      <Card>
        <CardHeader>
          <CardTitle>Quick Actions</CardTitle>
          <CardDescription>Navigate to related pages to resolve issues</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Button
            variant="outline"
            onClick={() => navigate('/hds-monitoring')}
            className="justify-start"
          >
            View HDS Monitoring
          </Button>
          <Button
            variant="outline"
            onClick={() => navigate('/e2e-monitoring')}
            className="justify-start"
          >
            Run E2E Tests
          </Button>
          <Button
            variant="outline"
            onClick={() => navigate('/production-status')}
            className="justify-start"
          >
            Production Alerts
          </Button>
          <Button
            variant="outline"
            onClick={() => navigate('/cron-jobs')}
            className="justify-start"
          >
            Manage Cron Jobs
          </Button>
          <Button
            variant="outline"
            onClick={() => navigate('/hds-go-live')}
            className="justify-start"
          >
            HDS Go-Live
          </Button>
          <Button
            variant="outline"
            onClick={() => navigate('/hds-auto-correction')}
            className="justify-start"
          >
            Auto-Correction
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
