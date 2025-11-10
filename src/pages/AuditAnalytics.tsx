import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Link } from "react-router-dom";
import { BarChart3, TrendingUp, RefreshCw, AlertCircle, Clock, Activity, Zap } from "lucide-react";
import { LineChart, Line, BarChart, Bar, PieChart, Pie, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Cell } from "recharts";
import { format, subHours, subDays } from "date-fns";
import { fr } from "date-fns/locale";

const COLORS = ["hsl(var(--chart-1))", "hsl(var(--chart-2))", "hsl(var(--chart-3))", "hsl(var(--chart-4))", "hsl(var(--chart-5))"];

const AuditAnalytics = () => {
  const [timeRange, setTimeRange] = useState<string>("24h");

  const getTimeRangeDate = () => {
    const now = new Date();
    switch (timeRange) {
      case "1h": return subHours(now, 1);
      case "6h": return subHours(now, 6);
      case "24h": return subHours(now, 24);
      case "7d": return subDays(now, 7);
      case "30d": return subDays(now, 30);
      default: return subHours(now, 24);
    }
  };

  // Fetch analytics data
  const { data: analytics, isLoading, refetch } = useQuery({
    queryKey: ["audit-analytics", timeRange],
    queryFn: async () => {
      const startDate = getTimeRangeDate();
      
      // Fetch all audit logs for the time range
      const { data: logs, error } = await supabase
        .from("audit_logs")
        .select("*")
        .gte("created_at_utc", startDate.toISOString())
        .order("created_at_utc", { ascending: false });

      if (error) throw error;

      // Calculate metrics
      const totalEvents = logs?.length || 0;
      const failedEvents = logs?.filter(l => l.success === false).length || 0;
      const errorRate = totalEvents > 0 ? ((failedEvents / totalEvents) * 100).toFixed(1) : "0";
      const avgDuration = logs?.filter(l => l.duration_ms).length 
        ? Math.round(logs.filter(l => l.duration_ms).reduce((sum, l) => sum + (l.duration_ms || 0), 0) / logs.filter(l => l.duration_ms).length)
        : 0;
      
      const lastHourDate = subHours(new Date(), 1);
      const eventsLastHour = logs?.filter(l => new Date(l.created_at_utc) >= lastHourDate).length || 0;

      // Group by hour for timeline
      const eventsByHour = logs?.reduce((acc, log) => {
        const hourKey = format(new Date(log.created_at_utc), "HH:00", { locale: fr });
        acc[hourKey] = (acc[hourKey] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);

      const timelineData = Object.entries(eventsByHour || {})
        .map(([hour, count]) => ({ hour, count }))
        .sort((a, b) => a.hour.localeCompare(b.hour));

      // Top events
      const eventCounts = logs?.reduce((acc, log) => {
        const eventName = log.function_name || log.event || "unknown";
        acc[eventName] = (acc[eventName] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);

      const topEvents = Object.entries(eventCounts || {})
        .map(([event, count]) => ({ event, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10);

      // Failure rate by function
      const functionStats = logs?.reduce((acc, log) => {
        const funcName = log.function_name || log.event || "unknown";
        if (!acc[funcName]) {
          acc[funcName] = { total: 0, failed: 0 };
        }
        acc[funcName].total += 1;
        if (log.success === false) {
          acc[funcName].failed += 1;
        }
        return acc;
      }, {} as Record<string, { total: number; failed: number }>);

      const failureRateData = Object.entries(functionStats || {})
        .map(([name, stats]) => ({
          name,
          rate: stats.total > 0 ? ((stats.failed / stats.total) * 100).toFixed(1) : "0",
          rateNum: stats.total > 0 ? (stats.failed / stats.total) * 100 : 0,
        }))
        .filter(f => f.rateNum > 0)
        .sort((a, b) => b.rateNum - a.rateNum)
        .slice(0, 8);

      // Duration distribution
      const durationBuckets = logs?.filter(l => l.duration_ms).reduce((acc, log) => {
        const bucket = Math.floor((log.duration_ms || 0) / 100) * 100;
        const bucketKey = `${bucket}-${bucket + 100}ms`;
        acc[bucketKey] = (acc[bucketKey] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);

      const durationData = Object.entries(durationBuckets || {})
        .map(([range, count]) => ({ range, count }))
        .slice(0, 15);

      return {
        totalEvents,
        errorRate,
        avgDuration,
        eventsLastHour,
        timelineData,
        topEvents,
        failureRateData,
        durationData,
      };
    },
    refetchInterval: 30000, // Refresh every 30s for real-time
  });

  return (
    <div className="min-h-screen bg-gradient-to-b from-secondary to-background">
      <header className="border-b bg-card/50 backdrop-blur-sm">
        <div className="container mx-auto px-4 py-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <BarChart3 className="h-8 w-8 text-primary" />
              <div>
                <h1 className="text-2xl font-bold">Analytics Audit Logs</h1>
                <p className="text-sm text-muted-foreground">
                  Visualisation des tendances et métriques en temps réel
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Link
                to="/audit-logs"
                className="px-4 py-2 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/90 transition-colors text-sm"
              >
                Journal détaillé
              </Link>
              <Link
                to="/cron-jobs"
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors text-sm"
              >
                ⏰ Cron Jobs
              </Link>
              <Link
                to="/"
                className="px-4 py-2 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/90 transition-colors text-sm"
              >
                ← Retour
              </Link>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        {/* Time Range Selector & Refresh */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <Clock className="h-5 w-5 text-muted-foreground" />
            <Select value={timeRange} onValueChange={setTimeRange}>
              <SelectTrigger className="w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1h">Dernière heure</SelectItem>
                <SelectItem value="6h">6 dernières heures</SelectItem>
                <SelectItem value="24h">24 dernières heures</SelectItem>
                <SelectItem value="7d">7 derniers jours</SelectItem>
                <SelectItem value="30d">30 derniers jours</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => refetch()} variant="outline" size="sm">
            <RefreshCw className="h-4 w-4 mr-2" />
            Actualiser
          </Button>
        </div>

        {isLoading ? (
          <div className="text-center py-12">
            <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary border-r-transparent"></div>
            <p className="mt-4 text-muted-foreground">Chargement des analytics...</p>
          </div>
        ) : (
          <>
            {/* Real-time Metrics */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-medium flex items-center gap-2">
                    <Activity className="h-4 w-4 text-blue-500" />
                    Total Événements
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold">{analytics?.totalEvents || 0}</div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Période sélectionnée
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-medium flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 text-red-500" />
                    Taux d'Erreur
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold">{analytics?.errorRate}%</div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Événements en échec
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-medium flex items-center gap-2">
                    <Clock className="h-4 w-4 text-purple-500" />
                    Durée Moyenne
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold">{analytics?.avgDuration}ms</div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Temps d'exécution
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-medium flex items-center gap-2">
                    <Zap className="h-4 w-4 text-yellow-500" />
                    Dernière Heure
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold">{analytics?.eventsLastHour || 0}</div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Événements récents
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* Timeline Chart */}
            <Card className="mb-8">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5" />
                  Volume d'Événements
                </CardTitle>
                <CardDescription>
                  Distribution horaire des événements d'audit
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <AreaChart data={analytics?.timelineData || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis 
                      dataKey="hour" 
                      stroke="hsl(var(--muted-foreground))"
                      style={{ fontSize: "12px" }}
                    />
                    <YAxis 
                      stroke="hsl(var(--muted-foreground))"
                      style={{ fontSize: "12px" }}
                    />
                    <Tooltip 
                      contentStyle={{ 
                        backgroundColor: "hsl(var(--popover))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: "6px"
                      }}
                    />
                    <Area 
                      type="monotone" 
                      dataKey="count" 
                      stroke="hsl(var(--primary))" 
                      fill="hsl(var(--primary) / 0.2)" 
                      name="Événements"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
              {/* Top Events */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <BarChart3 className="h-5 w-5" />
                    Top 10 Événements
                  </CardTitle>
                  <CardDescription>
                    Événements les plus fréquents
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={350}>
                    <BarChart data={analytics?.topEvents || []} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis 
                        type="number"
                        stroke="hsl(var(--muted-foreground))"
                        style={{ fontSize: "12px" }}
                      />
                      <YAxis 
                        dataKey="event" 
                        type="category"
                        width={150}
                        stroke="hsl(var(--muted-foreground))"
                        style={{ fontSize: "10px" }}
                      />
                      <Tooltip 
                        contentStyle={{ 
                          backgroundColor: "hsl(var(--popover))",
                          border: "1px solid hsl(var(--border))",
                          borderRadius: "6px"
                        }}
                      />
                      <Bar dataKey="count" fill="hsl(var(--chart-2))" name="Occurrences" />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              {/* Failure Rate by Function */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <AlertCircle className="h-5 w-5" />
                    Taux d'Échec par Fonction
                  </CardTitle>
                  <CardDescription>
                    Fonctions avec le plus d'erreurs
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={350}>
                    <BarChart data={analytics?.failureRateData || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis 
                        dataKey="name"
                        stroke="hsl(var(--muted-foreground))"
                        style={{ fontSize: "10px" }}
                        angle={-45}
                        textAnchor="end"
                        height={80}
                      />
                      <YAxis 
                        stroke="hsl(var(--muted-foreground))"
                        style={{ fontSize: "12px" }}
                        label={{ value: '%', position: 'insideLeft' }}
                      />
                      <Tooltip 
                        contentStyle={{ 
                          backgroundColor: "hsl(var(--popover))",
                          border: "1px solid hsl(var(--border))",
                          borderRadius: "6px"
                        }}
                        formatter={(value: any) => `${value}%`}
                      />
                      <Bar dataKey="rateNum" fill="hsl(var(--destructive))" name="Taux d'échec" />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            </div>

            {/* Duration Distribution */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="h-5 w-5" />
                  Distribution des Durées d'Exécution
                </CardTitle>
                <CardDescription>
                  Répartition des temps de traitement
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={analytics?.durationData || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis 
                      dataKey="range"
                      stroke="hsl(var(--muted-foreground))"
                      style={{ fontSize: "11px" }}
                      angle={-45}
                      textAnchor="end"
                      height={80}
                    />
                    <YAxis 
                      stroke="hsl(var(--muted-foreground))"
                      style={{ fontSize: "12px" }}
                    />
                    <Tooltip 
                      contentStyle={{ 
                        backgroundColor: "hsl(var(--popover))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: "6px"
                      }}
                    />
                    <Bar dataKey="count" fill="hsl(var(--chart-4))" name="Événements" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </>
        )}
      </main>
    </div>
  );
};

export default AuditAnalytics;
