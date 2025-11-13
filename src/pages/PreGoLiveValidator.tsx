import { useState } from "react";
import { CheckCircle2, XCircle, AlertTriangle, RefreshCw, Clock, Activity } from "lucide-react";
import { usePreGoLiveValidator } from "@/hooks/usePreGoLiveValidator";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";

export default function PreGoLiveValidator() {
  const { report, isLoading, error, refetch } = usePreGoLiveValidator();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refetch();
    setIsRefreshing(false);
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "PASS":
        return <CheckCircle2 className="h-5 w-5 text-green-500" />;
      case "FAIL":
        return <XCircle className="h-5 w-5 text-red-500" />;
      case "WARN":
        return <AlertTriangle className="h-5 w-5 text-yellow-500" />;
      case "SKIP":
        return <AlertTriangle className="h-5 w-5 text-gray-500" />;
      default:
        return <AlertTriangle className="h-5 w-5 text-gray-500" />;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "PASS":
        return <Badge className="bg-green-500">PASS</Badge>;
      case "FAIL":
        return <Badge variant="destructive">FAIL</Badge>;
      case "WARN":
        return <Badge className="bg-yellow-500">WARN</Badge>;
      case "SKIP":
        return <Badge variant="secondary">SKIP</Badge>;
      case "INCOMPLETE":
        return <Badge variant="destructive">INCOMPLETE</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const checks = report ? [
    {
      name: "Configuration",
      status: report.config_status,
      details: report.missing_keys?.length ? `Missing keys: ${report.missing_keys.join(", ")}` : "All required keys present",
    },
    {
      name: "OCR Service",
      status: report.ocr_status,
      latency: report.ocr_latency_ms,
      details: report.ocr_confidence ? `Confidence: ${(report.ocr_confidence * 100).toFixed(1)}%` : report.ocr_error,
    },
    {
      name: "Twilio SMS",
      status: report.twilio_status,
      latency: report.twilio_latency_ms,
      details: report.twilio_error || report.twilio_reason || "SMS test successful",
    },
    {
      name: "HDS Compliance",
      status: report.hds_status,
      details: report.hds_score ? `Score: ${report.hds_score}/100` : report.hds_error,
    },
    {
      name: "Critical Alerts",
      status: report.alerts_status,
      details: `${report.critical_alerts_count || 0} critical alerts`,
    },
    {
      name: "Monitoring",
      status: report.monitoring_status,
      details: report.ocr_usage ? `${report.ocr_usage.document_count} docs, $${report.ocr_usage.cost_usd.toFixed(2)}` : "No data",
    },
    {
      name: "Rollback Capability",
      status: report.rollback_status,
      details: report.rollback_error || "Rollback test successful",
    },
  ] : [];

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Pre-Go-Live Validator</h1>
          <p className="text-muted-foreground mt-2">
            Automated system readiness checks for production deployment
          </p>
        </div>
        <Button onClick={handleRefresh} disabled={isRefreshing || isLoading}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          Run Checks
        </Button>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>
            Failed to fetch validation report: {error.message}
          </AlertDescription>
        </Alert>
      )}

      {isLoading && (
        <Card>
          <CardContent className="flex items-center justify-center py-12">
            <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
          </CardContent>
        </Card>
      )}

      {report && (
        <>
          {/* Overall Status */}
          <Card className={report.go_live_ready ? "border-green-500" : "border-red-500"}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  {report.go_live_ready ? (
                    <CheckCircle2 className="h-10 w-10 text-green-500" />
                  ) : (
                    <XCircle className="h-10 w-10 text-red-500" />
                  )}
                  <div>
                    <CardTitle className="text-2xl">
                      {report.go_live_ready ? "GO LIVE READY ✅" : "NOT READY ❌"}
                    </CardTitle>
                    <CardDescription className="text-base mt-1">
                      {report.summary}
                    </CardDescription>
                  </div>
                </div>
                <div className="text-right">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Clock className="h-4 w-4" />
                    {report.total_duration_ms}ms
                  </div>
                  <div className="text-xs text-muted-foreground mt-1">
                    {new Date(report.timestamp).toLocaleString()}
                  </div>
                </div>
              </div>
            </CardHeader>
          </Card>

          {/* Check Results Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {checks.map((check, index) => (
              <Card key={index}>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-lg flex items-center gap-2">
                      {getStatusIcon(check.status)}
                      {check.name}
                    </CardTitle>
                    {getStatusBadge(check.status)}
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  {check.latency && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Activity className="h-4 w-4" />
                      {check.latency}ms
                    </div>
                  )}
                  <p className="text-sm text-muted-foreground">{check.details}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* HDS Details */}
          {report.hds_details && (
            <Card>
              <CardHeader>
                <CardTitle>HDS Validation Details</CardTitle>
              </CardHeader>
              <CardContent>
                <pre className="text-xs bg-muted p-4 rounded-lg overflow-auto">
                  {JSON.stringify(report.hds_details, null, 2)}
                </pre>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
