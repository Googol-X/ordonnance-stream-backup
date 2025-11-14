import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Activity, Clock, AlertTriangle, TrendingUp } from "lucide-react";
import { PipelineSuccessRate } from "@/components/monitoring/PipelineSuccessRate";
import { OCRLatencyChart } from "@/components/monitoring/OCRLatencyChart";
import { UrgencyDistribution } from "@/components/monitoring/UrgencyDistribution";
import { ErrorBreakdown } from "@/components/monitoring/ErrorBreakdown";

export default function Monitoring() {
  const { data: stats, isLoading } = useQuery({
    queryKey: ["monitoring-stats"],
    queryFn: async () => {
      const [pipelineData, urgencyData, errorData] = await Promise.all([
        supabase.from("pipeline_events").select("*").order("created_at_utc", { ascending: false }).limit(100),
        supabase.from("urgency_evaluations").select("urgency_level, created_at").order("created_at", { ascending: false }).limit(100),
        supabase.from("pipeline_events").select("step, status, error_message").eq("status", "ERROR").limit(50)
      ]);

      return {
        pipeline: pipelineData.data || [],
        urgency: urgencyData.data || [],
        errors: errorData.data || []
      };
    },
    refetchInterval: 30000 // Refresh every 30 seconds
  });

  const successRate = stats?.pipeline.length
    ? (stats.pipeline.filter(e => e.status === "SUCCESS").length / stats.pipeline.length * 100).toFixed(1)
    : "0";

  const avgLatency = stats?.pipeline.length
    ? (stats.pipeline.reduce((sum, e) => sum + (e.runtime_ms || 0), 0) / stats.pipeline.length).toFixed(0)
    : "0";

  const urgencyCount = {
    U1: stats?.urgency.filter(u => u.urgency_level === "U1").length || 0,
    U2: stats?.urgency.filter(u => u.urgency_level === "U2").length || 0,
    U3: stats?.urgency.filter(u => u.urgency_level === "U3").length || 0,
  };

  const totalErrors = stats?.errors.length || 0;

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Pipeline Monitoring</h1>
          <p className="text-muted-foreground">Real-time system metrics and performance</p>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Activity className="h-4 w-4 animate-pulse text-green-500" />
          <span>Live</span>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Success Rate</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{successRate}%</div>
            <p className="text-xs text-muted-foreground">
              Last 100 pipeline runs
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Avg Latency</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{avgLatency}ms</div>
            <p className="text-xs text-muted-foreground">
              Average processing time
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Critical Urgencies</CardTitle>
            <AlertTriangle className="h-4 w-4 text-red-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">{urgencyCount.U1}</div>
            <p className="text-xs text-muted-foreground">
              U1 cases detected
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Errors</CardTitle>
            <AlertTriangle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalErrors}</div>
            <p className="text-xs text-muted-foreground">
              Last 50 error events
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Detailed Charts */}
      <div className="grid gap-6 md:grid-cols-2">
        <PipelineSuccessRate data={stats?.pipeline || []} isLoading={isLoading} />
        <OCRLatencyChart data={stats?.pipeline || []} isLoading={isLoading} />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <UrgencyDistribution data={stats?.urgency || []} isLoading={isLoading} />
        <ErrorBreakdown data={stats?.errors || []} isLoading={isLoading} />
      </div>
    </div>
  );
}
