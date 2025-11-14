import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckCircle, XCircle } from "lucide-react";

interface PipelineEvent {
  status: string;
  step: string;
  created_at_utc: string;
}

interface PipelineSuccessRateProps {
  data: PipelineEvent[];
  isLoading: boolean;
}

export function PipelineSuccessRate({ data, isLoading }: PipelineSuccessRateProps) {
  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Pipeline Success Rate</CardTitle>
          <CardDescription>Loading...</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const successCount = data.filter(e => e.status === "SUCCESS").length;
  const errorCount = data.filter(e => e.status === "ERROR").length;
  const total = data.length;
  const successRate = total > 0 ? (successCount / total * 100).toFixed(1) : "0";

  const recentEvents = data.slice(0, 20);
  const statusByStep = recentEvents.reduce((acc, event) => {
    if (!acc[event.step]) {
      acc[event.step] = { success: 0, error: 0 };
    }
    if (event.status === "SUCCESS") {
      acc[event.step].success++;
    } else if (event.status === "ERROR") {
      acc[event.step].error++;
    }
    return acc;
  }, {} as Record<string, { success: number; error: number }>);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Pipeline Success Rate</CardTitle>
        <CardDescription>Last {total} pipeline events</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-4">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2">
              <CheckCircle className="h-5 w-5 text-green-500" />
              <span className="text-sm font-medium">Success: {successCount}</span>
            </div>
            <div className="w-full bg-secondary rounded-full h-2">
              <div 
                className="bg-green-500 h-2 rounded-full transition-all"
                style={{ width: `${successRate}%` }}
              />
            </div>
          </div>
          <div className="text-3xl font-bold">{successRate}%</div>
        </div>

        <div className="flex items-center gap-2">
          <XCircle className="h-5 w-5 text-red-500" />
          <span className="text-sm font-medium">Errors: {errorCount}</span>
        </div>

        <div className="space-y-2">
          <h4 className="text-sm font-medium">By Step (Last 20)</h4>
          {Object.entries(statusByStep).map(([step, counts]) => (
            <div key={step} className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground truncate">{step}</span>
              <div className="flex gap-2">
                <span className="text-green-600">{counts.success}</span>
                <span className="text-muted-foreground">/</span>
                <span className="text-red-600">{counts.error}</span>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
