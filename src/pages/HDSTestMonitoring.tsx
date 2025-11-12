import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { supabase } from "@/integrations/supabase/client";
import { Activity, AlertTriangle, CheckCircle2, Clock, TrendingUp, XCircle } from "lucide-react";
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";

interface TestStatus {
  doc_id: string;
  status: string;
  confidence_global?: number;
  created_at_utc: string;
  ocr_vendor: string;
}

interface PipelineEvent {
  event_id: string;
  doc_id: string;
  step: string;
  status: string;
  runtime_ms?: number;
  created_at_utc: string;
  error_message?: string;
}

interface SystemAlert {
  alert_id: string;
  alert_type: string;
  severity: string;
  message: string;
  resolved: boolean;
  created_at_utc: string;
}

interface PerformanceMetrics {
  avg_ocr_latency: number;
  avg_pipeline_latency: number;
  success_rate: number;
  total_tests: number;
  active_tests: number;
}

export default function HDSTestMonitoring() {
  const [activeTests, setActiveTests] = useState<TestStatus[]>([]);
  const [recentEvents, setRecentEvents] = useState<PipelineEvent[]>([]);
  const [activeAlerts, setActiveAlerts] = useState<SystemAlert[]>([]);
  const [metrics, setMetrics] = useState<PerformanceMetrics>({
    avg_ocr_latency: 0,
    avg_pipeline_latency: 0,
    success_rate: 0,
    total_tests: 0,
    active_tests: 0,
  });
  const [latencyHistory, setLatencyHistory] = useState<any[]>([]);

  // Charger les données initiales
  useEffect(() => {
    loadInitialData();
  }, []);

  // Écouter les mises à jour en temps réel
  useEffect(() => {
    const ingestionsChannel = supabase
      .channel("schema-db-changes-ingestions")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "ingestions",
        },
        (payload) => {
          console.log("Ingestion update:", payload);
          handleIngestionUpdate(payload);
        }
      )
      .subscribe();

    const eventsChannel = supabase
      .channel("schema-db-changes-pipeline-events")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "pipeline_events",
        },
        (payload) => {
          console.log("Pipeline event:", payload);
          handlePipelineEvent(payload);
        }
      )
      .subscribe();

    const alertsChannel = supabase
      .channel("schema-db-changes-alerts")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "system_alerts",
        },
        (payload) => {
          console.log("Alert update:", payload);
          handleAlertUpdate(payload);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ingestionsChannel);
      supabase.removeChannel(eventsChannel);
      supabase.removeChannel(alertsChannel);
    };
  }, []);

  const loadInitialData = async () => {
    // Charger les tests actifs (dernières 24h)
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const { data: tests } = await supabase
      .from("ingestions")
      .select("doc_id, status, confidence_global, created_at_utc, ocr_vendor")
      .gte("created_at_utc", oneDayAgo)
      .order("created_at_utc", { ascending: false })
      .limit(20);

    if (tests) {
      setActiveTests(tests);
      setMetrics((prev) => ({
        ...prev,
        total_tests: tests.length,
        active_tests: tests.filter((t) => t.status === "PROCESSING").length,
      }));
    }

    // Charger les événements récents
    const { data: events } = await supabase
      .from("pipeline_events")
      .select("event_id, doc_id, step, status, runtime_ms, created_at_utc, error_message")
      .gte("created_at_utc", oneDayAgo)
      .order("created_at_utc", { ascending: false })
      .limit(50);

    if (events) {
      setRecentEvents(events);
      calculateMetrics(events);
      buildLatencyHistory(events);
    }

    // Charger les alertes actives
    const { data: alerts } = await supabase
      .from("system_alerts")
      .select("alert_id, alert_type, severity, message, resolved, created_at_utc")
      .eq("resolved", false)
      .order("created_at_utc", { ascending: false })
      .limit(10);

    if (alerts) {
      setActiveAlerts(alerts);
    }
  };

  const handleIngestionUpdate = (payload: any) => {
    if (payload.eventType === "INSERT") {
      setActiveTests((prev) => [payload.new, ...prev].slice(0, 20));
      setMetrics((prev) => ({
        ...prev,
        total_tests: prev.total_tests + 1,
        active_tests: payload.new.status === "PROCESSING" ? prev.active_tests + 1 : prev.active_tests,
      }));
    } else if (payload.eventType === "UPDATE") {
      setActiveTests((prev) =>
        prev.map((test) => (test.doc_id === payload.new.doc_id ? payload.new : test))
      );
      setMetrics((prev) => ({
        ...prev,
        active_tests: activeTests.filter((t) => t.status === "PROCESSING").length,
      }));
    }
  };

  const handlePipelineEvent = (payload: any) => {
    const newEvent = payload.new;
    setRecentEvents((prev) => [newEvent, ...prev].slice(0, 50));

    // Mettre à jour les métriques
    if (newEvent.runtime_ms) {
      calculateMetrics([newEvent, ...recentEvents]);
      buildLatencyHistory([newEvent, ...recentEvents]);
    }
  };

  const handleAlertUpdate = (payload: any) => {
    if (payload.eventType === "INSERT") {
      setActiveAlerts((prev) => [payload.new, ...prev].slice(0, 10));
    } else if (payload.eventType === "UPDATE") {
      setActiveAlerts((prev) =>
        prev
          .map((alert) => (alert.alert_id === payload.new.alert_id ? payload.new : alert))
          .filter((alert) => !alert.resolved)
      );
    }
  };

  const calculateMetrics = (events: PipelineEvent[]) => {
    const ocrEvents = events.filter((e) => e.step === "ocr_complete" && e.runtime_ms);
    const pipelineEvents = events.filter((e) => e.step === "pipeline_complete" && e.runtime_ms);
    const successEvents = events.filter((e) => e.status === "SUCCESS");

    const avgOcrLatency =
      ocrEvents.length > 0
        ? ocrEvents.reduce((sum, e) => sum + (e.runtime_ms || 0), 0) / ocrEvents.length
        : 0;

    const avgPipelineLatency =
      pipelineEvents.length > 0
        ? pipelineEvents.reduce((sum, e) => sum + (e.runtime_ms || 0), 0) / pipelineEvents.length
        : 0;

    const successRate = events.length > 0 ? (successEvents.length / events.length) * 100 : 0;

    setMetrics((prev) => ({
      ...prev,
      avg_ocr_latency: Math.round(avgOcrLatency),
      avg_pipeline_latency: Math.round(avgPipelineLatency),
      success_rate: Math.round(successRate),
    }));
  };

  const buildLatencyHistory = (events: PipelineEvent[]) => {
    const last10Events = events
      .filter((e) => e.step === "pipeline_complete" && e.runtime_ms)
      .slice(0, 10)
      .reverse();

    const historyData = last10Events.map((e, i) => ({
      name: `T${i + 1}`,
      latency: e.runtime_ms || 0,
      doc_id: e.doc_id.substring(0, 8),
    }));

    setLatencyHistory(historyData);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "SUCCESS":
        return "default";
      case "PROCESSING":
        return "secondary";
      case "ERROR":
      case "FAILED":
        return "destructive";
      default:
        return "outline";
    }
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case "CRITICAL":
        return "destructive";
      case "HIGH":
        return "destructive";
      case "MEDIUM":
        return "secondary";
      case "LOW":
        return "outline";
      default:
        return "outline";
    }
  };

  return (
    <div className="container mx-auto p-6 max-w-7xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Activity className="h-8 w-8" />
            Monitoring Temps Réel HDS
          </h1>
          <p className="text-muted-foreground mt-2">
            Suivi en direct des tests patients et métriques de performance
          </p>
        </div>
        <Badge variant="secondary" className="text-sm">
          <span className="relative flex h-2 w-2 mr-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500"></span>
          </span>
          Live
        </Badge>
      </div>

      {/* Métriques principales */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Tests Actifs</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{metrics.active_tests}</div>
            <p className="text-xs text-muted-foreground mt-1">
              sur {metrics.total_tests} au total
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <Clock className="h-4 w-4" />
              Latence OCR Moy.
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{metrics.avg_ocr_latency}ms</div>
            <p className="text-xs text-muted-foreground mt-1">Google Vision API</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <TrendingUp className="h-4 w-4" />
              Latence Pipeline
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{metrics.avg_pipeline_latency}ms</div>
            <p className="text-xs text-muted-foreground mt-1">Bout en bout</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4" />
              Taux de Succès
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{metrics.success_rate}%</div>
            <p className="text-xs text-muted-foreground mt-1">Dernières 24h</p>
          </CardContent>
        </Card>
      </div>

      {/* Graphique de latence */}
      {latencyHistory.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Historique de Latence</CardTitle>
            <CardDescription>10 derniers tests complétés</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={latencyHistory}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis label={{ value: "ms", angle: -90, position: "insideLeft" }} />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      return (
                        <div className="bg-background border rounded-lg p-2 shadow-lg">
                          <p className="font-semibold">{payload[0].payload.doc_id}</p>
                          <p className="text-sm">Latence: {payload[0].value}ms</p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar dataKey="latency" fill="hsl(var(--primary))" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Alertes actives */}
      {activeAlerts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-orange-500" />
              Alertes Actives ({activeAlerts.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {activeAlerts.map((alert) => (
              <Alert key={alert.alert_id} variant={alert.severity === "CRITICAL" ? "destructive" : "default"}>
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <Badge variant={getSeverityColor(alert.severity)} className="text-xs">
                        {alert.severity}
                      </Badge>
                      <Badge variant="outline" className="text-xs">
                        {alert.alert_type}
                      </Badge>
                    </div>
                    <AlertDescription>{alert.message}</AlertDescription>
                    <p className="text-xs text-muted-foreground mt-1">
                      {new Date(alert.created_at_utc).toLocaleString("fr-FR")}
                    </p>
                  </div>
                </div>
              </Alert>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Tests actifs */}
      <Card>
        <CardHeader>
          <CardTitle>Tests Récents</CardTitle>
          <CardDescription>20 derniers tests patients</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {activeTests.map((test) => (
              <div
                key={test.doc_id}
                className="flex items-center justify-between p-3 border rounded-lg hover:bg-accent/50 transition-colors"
              >
                <div className="flex items-center gap-3 flex-1">
                  {test.status === "SUCCESS" ? (
                    <CheckCircle2 className="h-5 w-5 text-green-500 flex-shrink-0" />
                  ) : test.status === "PROCESSING" ? (
                    <Activity className="h-5 w-5 text-blue-500 animate-pulse flex-shrink-0" />
                  ) : (
                    <XCircle className="h-5 w-5 text-red-500 flex-shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="font-mono text-sm truncate">{test.doc_id}</div>
                    <div className="text-xs text-muted-foreground">
                      {new Date(test.created_at_utc).toLocaleString("fr-FR")}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {test.confidence_global !== null && test.confidence_global !== undefined && (
                    <Badge variant="outline" className="text-xs">
                      {(test.confidence_global * 100).toFixed(0)}%
                    </Badge>
                  )}
                  <Badge variant={getStatusColor(test.status)} className="text-xs">
                    {test.status}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Événements récents */}
      <Card>
        <CardHeader>
          <CardTitle>Événements Pipeline</CardTitle>
          <CardDescription>Flux d'événements en temps réel</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-1 max-h-[400px] overflow-y-auto">
            {recentEvents.slice(0, 20).map((event) => (
              <div
                key={event.event_id}
                className="flex items-start gap-2 text-xs p-2 border-l-2 border-border hover:bg-accent/30 transition-colors"
                style={{
                  borderLeftColor:
                    event.status === "SUCCESS"
                      ? "hsl(var(--primary))"
                      : event.status === "ERROR"
                      ? "hsl(var(--destructive))"
                      : "hsl(var(--muted))",
                }}
              >
                <span className="text-muted-foreground whitespace-nowrap">
                  {new Date(event.created_at_utc).toLocaleTimeString("fr-FR")}
                </span>
                <span className="font-mono">{event.doc_id.substring(0, 12)}</span>
                <Badge variant="outline" className="text-xs">
                  {event.step}
                </Badge>
                <Badge variant={getStatusColor(event.status)} className="text-xs">
                  {event.status}
                </Badge>
                {event.runtime_ms && (
                  <span className="text-muted-foreground">{event.runtime_ms}ms</span>
                )}
                {event.error_message && (
                  <span className="text-destructive truncate">{event.error_message}</span>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
