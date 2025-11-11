import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertCircle, AlertTriangle, Info } from "lucide-react";
import { format } from "date-fns";
import { useState } from "react";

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
  const [activeTab, setActiveTab] = useState<string>("all");

  const criticalAlerts = alerts.filter(a => a.severity === "critical");
  const warningAlerts = alerts.filter(a => a.severity === "warning");
  const infoAlerts = alerts.filter(a => a.severity === "info");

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

  const renderAlertsList = (alertsToShow: SystemAlert[]) => {
    if (alertsToShow.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
          <Info className="h-8 w-8 mb-2" />
          <p>Aucune alerte dans cette catégorie</p>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        {alertsToShow.map((alert) => (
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
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span>Alertes actives ({alerts.length})</span>
          {criticalAlerts.length > 0 && (
            <Badge variant="destructive" className="ml-2">
              {criticalAlerts.length} Critique{criticalAlerts.length > 1 ? 's' : ''}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {alerts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
            <Info className="h-8 w-8 mb-2" />
            <p>Aucune alerte active</p>
          </div>
        ) : (
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="grid w-full grid-cols-4">
              <TabsTrigger value="all" className="relative">
                Toutes
                <Badge variant="secondary" className="ml-1 h-5 px-1.5 text-xs">
                  {alerts.length}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="critical" className="relative">
                Critiques
                {criticalAlerts.length > 0 && (
                  <Badge variant="destructive" className="ml-1 h-5 px-1.5 text-xs">
                    {criticalAlerts.length}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="warning" className="relative">
                Avertissements
                {warningAlerts.length > 0 && (
                  <Badge className="ml-1 h-5 px-1.5 text-xs bg-yellow-500/10 text-yellow-500">
                    {warningAlerts.length}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="info" className="relative">
                Info
                {infoAlerts.length > 0 && (
                  <Badge variant="outline" className="ml-1 h-5 px-1.5 text-xs">
                    {infoAlerts.length}
                  </Badge>
                )}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="all" className="mt-4">
              <ScrollArea className="h-[400px]">
                {renderAlertsList(alerts)}
              </ScrollArea>
            </TabsContent>

            <TabsContent value="critical" className="mt-4">
              <ScrollArea className="h-[400px]">
                {renderAlertsList(criticalAlerts)}
              </ScrollArea>
            </TabsContent>

            <TabsContent value="warning" className="mt-4">
              <ScrollArea className="h-[400px]">
                {renderAlertsList(warningAlerts)}
              </ScrollArea>
            </TabsContent>

            <TabsContent value="info" className="mt-4">
              <ScrollArea className="h-[400px]">
                {renderAlertsList(infoAlerts)}
              </ScrollArea>
            </TabsContent>
          </Tabs>
        )}
      </CardContent>
    </Card>
  );
};
