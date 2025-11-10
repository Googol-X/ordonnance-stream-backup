import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AlertCircle, AlertTriangle, Info } from "lucide-react";
import { format } from "date-fns";

interface SystemAlert {
  alert_id: string;
  alert_type: string;
  severity: string;
  message: string;
  metadata: any;
  resolved: boolean;
  created_at_utc: string;
}

interface ActiveAlertsListProps {
  alerts: SystemAlert[];
}

export const ActiveAlertsList = ({ alerts }: ActiveAlertsListProps) => {
  const getSeverityIcon = (severity: string) => {
    if (severity === "critical") return <AlertCircle className="h-4 w-4 text-red-500" />;
    if (severity === "warning") return <AlertTriangle className="h-4 w-4 text-yellow-500" />;
    return <Info className="h-4 w-4 text-blue-500" />;
  };

  const getSeverityColor = (severity: string) => {
    if (severity === "critical") return "bg-red-500/10 text-red-500 border-red-500/20";
    if (severity === "warning") return "bg-yellow-500/10 text-yellow-500 border-yellow-500/20";
    return "bg-blue-500/10 text-blue-500 border-blue-500/20";
  };

  if (alerts.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Alertes actives</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
            <Info className="h-8 w-8 mb-2" />
            <p>Aucune alerte active</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Alertes actives ({alerts.length})</CardTitle>
      </CardHeader>
      <CardContent>
        <ScrollArea className="h-[400px]">
          <div className="space-y-4">
            {alerts.map((alert) => (
              <div
                key={alert.alert_id}
                className="flex items-start space-x-3 p-3 border border-border rounded-lg bg-card hover:bg-accent/5 transition-colors"
              >
                <div className="mt-0.5">{getSeverityIcon(alert.severity)}</div>
                <div className="flex-1 space-y-1">
                  <div className="flex items-center justify-between">
                    <Badge className={getSeverityColor(alert.severity)}>
                      {alert.alert_type}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {format(new Date(alert.created_at_utc), "dd/MM/yyyy HH:mm")}
                    </span>
                  </div>
                  <p className="text-sm">{alert.message}</p>
                  {alert.metadata?.score && (
                    <p className="text-xs text-muted-foreground">
                      Score: {alert.metadata.score}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
};
