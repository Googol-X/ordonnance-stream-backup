import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Shield, AlertTriangle, Ban, Activity, TrendingUp, Clock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { useToast } from "@/hooks/use-toast";

interface SecurityMetrics {
  rateLimitedRequests: number;
  failedAuthAttempts: number;
  blockedIPs: number;
  totalAuditLogs: number;
}

interface TimeSeriesData {
  timestamp: string;
  rate_limited: number;
  auth_failed: number;
}

interface TopIP {
  ip_address: string;
  count: number;
  last_attempt: string;
}

export default function SecurityDashboard() {
  const [metrics, setMetrics] = useState<SecurityMetrics>({
    rateLimitedRequests: 0,
    failedAuthAttempts: 0,
    blockedIPs: 0,
    totalAuditLogs: 0,
  });
  const [timeSeriesData, setTimeSeriesData] = useState<TimeSeriesData[]>([]);
  const [topBlockedIPs, setTopBlockedIPs] = useState<TopIP[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState<Date>(new Date());
  const { toast } = useToast();

  const fetchSecurityMetrics = async () => {
    try {
      // Fetch rate limited requests (last 24h)
      const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      
      const { data: rateLimitData, error: rateLimitError } = await supabase
        .from("rate_limit_counters")
        .select("count")
        .gte("window_start", twentyFourHoursAgo);

      if (rateLimitError) throw rateLimitError;

      const totalRateLimited = rateLimitData?.reduce((sum, item) => sum + (item.count || 0), 0) || 0;

      // Fetch failed auth attempts from audit_logs
      const { data: auditData, error: auditError } = await supabase
        .from("audit_logs")
        .select("*")
        .gte("created_at_utc", twentyFourHoursAgo)
        .eq("success", false);

      if (auditError) throw auditError;

      const failedAuthCount = auditData?.filter(log => 
        log.action?.includes("auth") || log.function_name?.includes("auth")
      ).length || 0;

      // Count unique blocked IPs
      const uniqueIPs = new Set(auditData?.map(log => log.ip_address).filter(Boolean));

      // Fetch total audit logs
      const { count: totalLogs } = await supabase
        .from("audit_logs")
        .select("*", { count: "exact", head: true })
        .gte("created_at_utc", twentyFourHoursAgo);

      setMetrics({
        rateLimitedRequests: totalRateLimited,
        failedAuthAttempts: failedAuthCount,
        blockedIPs: uniqueIPs.size,
        totalAuditLogs: totalLogs || 0,
      });

      // Fetch time series data (last 12 hours, hourly)
      const { data: timeSeriesRaw } = await supabase
        .from("audit_logs")
        .select("created_at_utc, success, action")
        .gte("created_at_utc", new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString())
        .order("created_at_utc", { ascending: true });

      // Aggregate by hour
      const hourlyData: Record<string, { rate_limited: number; auth_failed: number }> = {};
      
      timeSeriesRaw?.forEach((log: any) => {
        const hour = new Date(log.created_at_utc).toISOString().slice(0, 13) + ":00";
        if (!hourlyData[hour]) {
          hourlyData[hour] = { rate_limited: 0, auth_failed: 0 };
        }
        if (!log.success) {
          if (log.action?.includes("rate_limit")) {
            hourlyData[hour].rate_limited++;
          } else if (log.action?.includes("auth")) {
            hourlyData[hour].auth_failed++;
          }
        }
      });

      const timeSeriesArray = Object.entries(hourlyData)
        .map(([timestamp, data]) => ({
          timestamp: new Date(timestamp).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
          ...data,
        }))
        .slice(-12); // Last 12 hours

      setTimeSeriesData(timeSeriesArray);

      // Fetch top blocked IPs
      const ipCounts: Record<string, { count: number; last_attempt: string }> = {};
      
      auditData?.forEach((log: any) => {
        if (log.ip_address && !log.success) {
          if (!ipCounts[log.ip_address]) {
            ipCounts[log.ip_address] = { count: 0, last_attempt: log.created_at_utc };
          }
          ipCounts[log.ip_address].count++;
          if (new Date(log.created_at_utc) > new Date(ipCounts[log.ip_address].last_attempt)) {
            ipCounts[log.ip_address].last_attempt = log.created_at_utc;
          }
        }
      });

      const topIPs = Object.entries(ipCounts)
        .map(([ip, data]) => ({
          ip_address: ip,
          count: data.count,
          last_attempt: data.last_attempt,
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10);

      setTopBlockedIPs(topIPs);
      setLastUpdate(new Date());
      setIsLoading(false);
    } catch (error) {
      console.error("Error fetching security metrics:", error);
      toast({
        title: "Erreur",
        description: "Impossible de charger les métriques de sécurité",
        variant: "destructive",
      });
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchSecurityMetrics();

    // Set up realtime subscription for audit_logs
    const channel = supabase
      .channel("security-metrics")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "audit_logs",
        },
        (payload) => {
          console.log("[SECURITY] New audit log:", payload);
          // Refresh metrics when new logs arrive
          fetchSecurityMetrics();
        }
      )
      .subscribe();

    // Refresh every 30 seconds
    const interval = setInterval(() => {
      fetchSecurityMetrics();
    }, 30000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(interval);
    };
  }, []);

  const getMetricColor = (value: number, threshold: number) => {
    if (value === 0) return "text-green-500";
    if (value < threshold) return "text-yellow-500";
    return "text-red-500";
  };

  return (
    <div className="container mx-auto p-6 max-w-7xl">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <Shield className="h-8 w-8 text-primary" />
          <div>
            <h1 className="text-3xl font-bold">Dashboard Sécurité</h1>
            <p className="text-muted-foreground">
              Métriques et surveillance en temps réel
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Clock className="h-4 w-4" />
          <span>Dernière mise à jour: {lastUpdate.toLocaleTimeString("fr-FR")}</span>
          <Badge variant="outline" className="ml-2">
            <Activity className="h-3 w-3 mr-1 animate-pulse" />
            Live
          </Badge>
        </div>
      </div>

      <Alert className="mb-6">
        <Shield className="h-4 w-4" />
        <AlertDescription>
          Ce dashboard affiche les métriques de sécurité des dernières 24 heures avec mise à jour automatique toutes les 30 secondes.
        </AlertDescription>
      </Alert>

      {/* Key Metrics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Requêtes Rate-Limitées
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <div className={`text-3xl font-bold ${getMetricColor(metrics.rateLimitedRequests, 100)}`}>
                {isLoading ? "..." : metrics.rateLimitedRequests}
              </div>
              <Ban className="h-8 w-8 text-muted-foreground" />
            </div>
            <p className="text-xs text-muted-foreground mt-2">Dernières 24h</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Tentatives Auth Échouées
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <div className={`text-3xl font-bold ${getMetricColor(metrics.failedAuthAttempts, 50)}`}>
                {isLoading ? "..." : metrics.failedAuthAttempts}
              </div>
              <AlertTriangle className="h-8 w-8 text-muted-foreground" />
            </div>
            <p className="text-xs text-muted-foreground mt-2">Dernières 24h</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              IPs Bloquées
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <div className={`text-3xl font-bold ${getMetricColor(metrics.blockedIPs, 20)}`}>
                {isLoading ? "..." : metrics.blockedIPs}
              </div>
              <Shield className="h-8 w-8 text-muted-foreground" />
            </div>
            <p className="text-xs text-muted-foreground mt-2">IPs uniques</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total Audit Logs
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <div className="text-3xl font-bold">
                {isLoading ? "..." : metrics.totalAuditLogs}
              </div>
              <Activity className="h-8 w-8 text-muted-foreground" />
            </div>
            <p className="text-xs text-muted-foreground mt-2">Dernières 24h</p>
          </CardContent>
        </Card>
      </div>

      {/* Time Series Chart */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5" />
            Évolution des incidents (12 dernières heures)
          </CardTitle>
          <CardDescription>
            Nombre de requêtes rate-limitées et tentatives d'authentification échouées par heure
          </CardDescription>
        </CardHeader>
        <CardContent>
          {timeSeriesData.length > 0 ? (
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={timeSeriesData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="timestamp" />
                <YAxis />
                <Tooltip />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="rate_limited"
                  stroke="hsl(var(--destructive))"
                  name="Rate Limited"
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="auth_failed"
                  stroke="hsl(var(--warning))"
                  name="Auth Failed"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex items-center justify-center h-[300px] text-muted-foreground">
              {isLoading ? "Chargement des données..." : "Aucune donnée disponible"}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Top Blocked IPs */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Ban className="h-5 w-5" />
            Top 10 des IPs bloquées
          </CardTitle>
          <CardDescription>
            Adresses IP avec le plus de tentatives d'accès échouées
          </CardDescription>
        </CardHeader>
        <CardContent>
          {topBlockedIPs.length > 0 ? (
            <>
              <ResponsiveContainer width="100%" height={300} className="mb-6">
                <BarChart data={topBlockedIPs.slice(0, 10)}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="ip_address" angle={-45} textAnchor="end" height={100} />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="count" fill="hsl(var(--destructive))" name="Tentatives" />
                </BarChart>
              </ResponsiveContainer>

              <div className="space-y-2">
                {topBlockedIPs.map((ip, index) => (
                  <div
                    key={ip.ip_address}
                    className="flex items-center justify-between p-3 rounded-lg bg-muted/50 hover:bg-muted transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <Badge variant="destructive" className="w-8 h-8 flex items-center justify-center rounded-full">
                        {index + 1}
                      </Badge>
                      <div>
                        <p className="font-mono font-semibold">{ip.ip_address}</p>
                        <p className="text-xs text-muted-foreground">
                          Dernière tentative: {new Date(ip.last_attempt).toLocaleString("fr-FR")}
                        </p>
                      </div>
                    </div>
                    <Badge variant="outline" className="text-lg font-semibold">
                      {ip.count} tentatives
                    </Badge>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex items-center justify-center h-[200px] text-muted-foreground">
              {isLoading ? "Chargement des données..." : "Aucune IP bloquée"}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
