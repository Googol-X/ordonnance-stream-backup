import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Clock } from "lucide-react";

interface PipelineEvent {
  runtime_ms: number | null;
  step: string;
  created_at_utc: string;
}

interface OCRLatencyChartProps {
  data: PipelineEvent[];
  isLoading: boolean;
}

export function OCRLatencyChart({ data, isLoading }: OCRLatencyChartProps) {
  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>OCR Latency</CardTitle>
          <CardDescription>Loading...</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const latencyData = data
    .filter(e => e.runtime_ms !== null && e.runtime_ms > 0)
    .map(e => e.runtime_ms as number);

  const avgLatency = latencyData.length > 0
    ? (latencyData.reduce((sum, val) => sum + val, 0) / latencyData.length).toFixed(0)
    : "0";

  const minLatency = latencyData.length > 0 ? Math.min(...latencyData).toFixed(0) : "0";
  const maxLatency = latencyData.length > 0 ? Math.max(...latencyData).toFixed(0) : "0";

  // Calculate percentiles
  const sortedLatency = [...latencyData].sort((a, b) => a - b);
  const p50 = sortedLatency.length > 0
    ? sortedLatency[Math.floor(sortedLatency.length * 0.5)].toFixed(0)
    : "0";
  const p95 = sortedLatency.length > 0
    ? sortedLatency[Math.floor(sortedLatency.length * 0.95)].toFixed(0)
    : "0";
  const p99 = sortedLatency.length > 0
    ? sortedLatency[Math.floor(sortedLatency.length * 0.99)].toFixed(0)
    : "0";

  // Group by latency buckets for visualization
  const buckets = [
    { label: "< 1s", max: 1000 },
    { label: "1-2s", max: 2000 },
    { label: "2-5s", max: 5000 },
    { label: "5-10s", max: 10000 },
    { label: "> 10s", max: Infinity }
  ];

  const bucketCounts = buckets.map(bucket => ({
    label: bucket.label,
    count: latencyData.filter(val => 
      (bucket.label === "< 1s" ? val < bucket.max : val >= (buckets[buckets.indexOf(bucket) - 1]?.max || 0) && val < bucket.max)
    ).length
  }));

  const maxCount = Math.max(...bucketCounts.map(b => b.count), 1);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Clock className="h-5 w-5" />
          OCR Latency
        </CardTitle>
        <CardDescription>Processing time distribution</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-3 gap-4 text-center">
          <div>
            <div className="text-2xl font-bold">{avgLatency}ms</div>
            <div className="text-xs text-muted-foreground">Average</div>
          </div>
          <div>
            <div className="text-2xl font-bold">{minLatency}ms</div>
            <div className="text-xs text-muted-foreground">Min</div>
          </div>
          <div>
            <div className="text-2xl font-bold">{maxLatency}ms</div>
            <div className="text-xs text-muted-foreground">Max</div>
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="text-sm font-medium">Percentiles</h4>
          <div className="grid grid-cols-3 gap-2 text-sm">
            <div>
              <span className="text-muted-foreground">P50:</span>
              <span className="ml-2 font-medium">{p50}ms</span>
            </div>
            <div>
              <span className="text-muted-foreground">P95:</span>
              <span className="ml-2 font-medium">{p95}ms</span>
            </div>
            <div>
              <span className="text-muted-foreground">P99:</span>
              <span className="ml-2 font-medium">{p99}ms</span>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="text-sm font-medium">Distribution</h4>
          {bucketCounts.map(bucket => (
            <div key={bucket.label} className="flex items-center gap-2">
              <div className="w-16 text-xs text-muted-foreground">{bucket.label}</div>
              <div className="flex-1 bg-secondary rounded-full h-2">
                <div 
                  className="bg-primary h-2 rounded-full transition-all"
                  style={{ width: `${(bucket.count / maxCount) * 100}%` }}
                />
              </div>
              <div className="w-8 text-xs text-right">{bucket.count}</div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
