import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface ErrorData {
  step: string;
  status: string;
  error_message: string | null;
}

interface ErrorBreakdownProps {
  data: ErrorData[];
  isLoading: boolean;
}

export function ErrorBreakdown({ data, isLoading }: ErrorBreakdownProps) {
  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Error Breakdown</CardTitle>
          <CardDescription>Loading...</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  // Group errors by step
  const errorsByStep = data.reduce((acc, error) => {
    const step = error.step || "unknown";
    if (!acc[step]) {
      acc[step] = [];
    }
    acc[step].push(error);
    return acc;
  }, {} as Record<string, ErrorData[]>);

  const stepCounts = Object.entries(errorsByStep)
    .map(([step, errors]) => ({
      step,
      count: errors.length,
      percentage: (errors.length / data.length * 100).toFixed(1)
    }))
    .sort((a, b) => b.count - a.count);

  const maxCount = Math.max(...stepCounts.map(s => s.count), 1);

  // Get recent error messages
  const recentErrors = data.slice(0, 5);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <AlertCircle className="h-5 w-5 text-red-500" />
          Error Breakdown
        </CardTitle>
        <CardDescription>Errors by pipeline stage</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <h4 className="text-sm font-medium">By Stage</h4>
          {stepCounts.length > 0 ? (
            stepCounts.map(({ step, count, percentage }) => (
              <div key={step} className="space-y-1">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground truncate">{step}</span>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-red-600">{count}</span>
                    <span className="text-xs text-muted-foreground">({percentage}%)</span>
                  </div>
                </div>
                <div className="w-full bg-secondary rounded-full h-2">
                  <div 
                    className="bg-red-500 h-2 rounded-full transition-all"
                    style={{ width: `${(count / maxCount) * 100}%` }}
                  />
                </div>
              </div>
            ))
          ) : (
            <div className="text-sm text-muted-foreground text-center py-4">
              No errors in recent events
            </div>
          )}
        </div>

        {recentErrors.length > 0 && (
          <div className="space-y-2 pt-4 border-t">
            <h4 className="text-sm font-medium">Recent Errors</h4>
            <div className="space-y-2">
              {recentErrors.map((error, index) => (
                <div key={index} className="p-2 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800 rounded text-xs">
                  <div className="flex items-center gap-2 mb-1">
                    <Badge variant="destructive" className="text-xs">
                      {error.step}
                    </Badge>
                  </div>
                  <p className="text-red-800 dark:text-red-200 truncate">
                    {error.error_message || "No error message"}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="pt-4 border-t">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Total Errors</span>
            <span className="text-2xl font-bold text-red-600">{data.length}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
