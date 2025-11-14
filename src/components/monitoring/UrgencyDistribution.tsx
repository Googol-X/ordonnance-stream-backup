import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertTriangle } from "lucide-react";

interface UrgencyData {
  urgency_level: string;
  created_at: string;
}

interface UrgencyDistributionProps {
  data: UrgencyData[];
  isLoading: boolean;
}

export function UrgencyDistribution({ data, isLoading }: UrgencyDistributionProps) {
  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Urgency Distribution</CardTitle>
          <CardDescription>Loading...</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const urgencyCounts = {
    U1: data.filter(u => u.urgency_level === "U1").length,
    U2: data.filter(u => u.urgency_level === "U2").length,
    U3: data.filter(u => u.urgency_level === "U3").length,
    NORMAL: data.filter(u => u.urgency_level === "NORMAL").length,
  };

  const total = Object.values(urgencyCounts).reduce((sum, count) => sum + count, 0);

  const urgencyConfig = [
    { level: "U1", label: "Critical", color: "bg-red-500", textColor: "text-red-600" },
    { level: "U2", label: "High", color: "bg-orange-500", textColor: "text-orange-600" },
    { level: "U3", label: "Medium", color: "bg-yellow-500", textColor: "text-yellow-600" },
    { level: "NORMAL", label: "Normal", color: "bg-green-500", textColor: "text-green-600" },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <AlertTriangle className="h-5 w-5" />
          Urgency Distribution
        </CardTitle>
        <CardDescription>Last {total} evaluations</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-3">
          {urgencyConfig.map(config => {
            const count = urgencyCounts[config.level as keyof typeof urgencyCounts];
            const percentage = total > 0 ? (count / total * 100).toFixed(1) : "0";
            
            return (
              <div key={config.level} className="space-y-1">
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <div className={`w-3 h-3 rounded-full ${config.color}`} />
                    <span className="font-medium">{config.level}</span>
                    <span className="text-muted-foreground">({config.label})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`font-bold ${config.textColor}`}>{count}</span>
                    <span className="text-muted-foreground">({percentage}%)</span>
                  </div>
                </div>
                <div className="w-full bg-secondary rounded-full h-2">
                  <div 
                    className={`${config.color} h-2 rounded-full transition-all`}
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="pt-4 border-t">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Total Evaluations</span>
            <span className="text-2xl font-bold">{total}</span>
          </div>
        </div>

        {urgencyCounts.U1 > 0 && (
          <div className="p-3 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800 rounded-lg">
            <div className="flex items-center gap-2 text-sm text-red-800 dark:text-red-200">
              <AlertTriangle className="h-4 w-4" />
              <span className="font-medium">{urgencyCounts.U1} critical cases require immediate attention</span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
