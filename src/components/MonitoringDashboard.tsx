import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Activity, TrendingUp, AlertTriangle, CheckCircle, RefreshCcw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";

interface KPIData {
  ocr_quality: {
    avg_confidence: number;
    min_confidence: number;
    max_confidence: number;
    p25_confidence: number;
    p50_confidence: number;
    p75_confidence: number;
    low_confidence_count: number;
    low_confidence_pct: number;
  };
  parsing_quality: {
    avg_tests_extraits: number;
    avg_low_confidence: number;
    empty_count: number;
    empty_pct: number;
  };
  urgence_distribution: {
    u1_count: number;
    u2_count: number;
    u3_count: number;
    u0_count: number;
  };
  pipeline_performance: {
    success_count: number;
    failed_count: number;
    avg_runtime_ms: number;
    p95_runtime_ms: number;
  };
  volumes: {
    total_documents: number;
    total_dossiers: number;
  };
}

export const MonitoringDashboard = () => {
  const [kpis, setKpis] = useState<KPIData | null>(null);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  const fetchData = async () => {
    setLoading(true);
    
    try {
      // Calculer les KPI des 7 derniers jours
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - 7);
      
      const { data: kpisData, error: kpisError } = await supabase.rpc('calculate_kpis', {
        start_date: startDate.toISOString(),
        end_date: new Date().toISOString()
      });

      if (kpisError) throw kpisError;
      
      setKpis(kpisData as unknown as KPIData);

      // Récupérer les alertes récentes non résolues
      const { data: alertsData, error: alertsError } = await supabase
        .from("system_alerts")
        .select("*")
        .eq("resolved", false)
        .order("created_at_utc", { ascending: false })
        .limit(10);

      if (alertsError) throw alertsError;
      
      setAlerts(alertsData || []);

    } catch (error) {
      console.error("Erreur de chargement des données:", error);
      toast({
        title: "Erreur",
        description: "Impossible de charger les données de monitoring",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const generateSnapshot = async () => {
    try {
      toast({
        title: "Génération en cours",
        description: "Création du snapshot quotidien..."
      });

      const { error } = await supabase.functions.invoke("generate-monitoring-snapshot");
      
      if (error) throw error;
      
      toast({
        title: "Snapshot généré",
        description: "Les métriques ont été mises à jour"
      });
      
      fetchData();
    } catch (error) {
      toast({
        title: "Erreur",
        description: error instanceof Error ? error.message : "Erreur inconnue",
        variant: "destructive"
      });
    }
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case "critical": return "bg-red-500";
      case "warning": return "bg-yellow-500";
      default: return "bg-blue-500";
    }
  };

  const getHealthScore = () => {
    if (!kpis) return 0;
    
    let score = 100;
    
    // Pénalités
    if (kpis.ocr_quality.avg_confidence < 0.85) score -= 20;
    if (kpis.parsing_quality.empty_pct > 5) score -= 15;
    if (kpis.pipeline_performance.failed_count > kpis.pipeline_performance.success_count * 0.1) score -= 20;
    if (kpis.pipeline_performance.p95_runtime_ms > 12000) score -= 10;
    
    return Math.max(0, score);
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!kpis) return null;

  const healthScore = getHealthScore();
  const totalUrgences = kpis.urgence_distribution.u1_count + kpis.urgence_distribution.u2_count + 
                        kpis.urgence_distribution.u3_count + kpis.urgence_distribution.u0_count;

  return (
    <div className="space-y-6">
      {/* Header avec score de santé */}
      <Card className={`border-2 ${healthScore >= 80 ? "border-green-500" : healthScore >= 60 ? "border-yellow-500" : "border-red-500"}`}>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-2xl">Dashboard Qualité</CardTitle>
              <CardDescription>Monitoring des 7 derniers jours</CardDescription>
            </div>
            <Button onClick={generateSnapshot} variant="outline">
              <RefreshCcw className="h-4 w-4 mr-2" />
              Actualiser
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between">
            <div>
              <div className="text-4xl font-bold mb-2">{healthScore}%</div>
              <div className="text-sm text-muted-foreground">Score de santé global</div>
            </div>
            <div className={`text-6xl ${healthScore >= 80 ? "text-green-500" : healthScore >= 60 ? "text-yellow-500" : "text-red-500"}`}>
              {healthScore >= 80 ? <CheckCircle /> : <AlertTriangle />}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Alertes actives */}
      {alerts.length > 0 && (
        <Card className="border-yellow-500">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-yellow-500" />
              Alertes Actives ({alerts.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {alerts.map((alert) => (
                <div key={alert.alert_id} className="flex items-center justify-between p-3 bg-secondary rounded-lg">
                  <div className="flex-1">
                    <div className="font-semibold">{alert.message}</div>
                    <div className="text-xs text-muted-foreground">
                      {new Date(alert.created_at_utc).toLocaleString("fr-FR")}
                    </div>
                  </div>
                  <Badge className={getSeverityColor(alert.severity)}>
                    {alert.severity}
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* KPI Cards */}
      <Tabs defaultValue="overview" className="w-full">
        <TabsList className="grid w-full grid-cols-5">
          <TabsTrigger value="overview">Vue d'ensemble</TabsTrigger>
          <TabsTrigger value="ocr">OCR</TabsTrigger>
          <TabsTrigger value="parsing">Parsing</TabsTrigger>
          <TabsTrigger value="urgences">Urgences</TabsTrigger>
          <TabsTrigger value="pipeline">Pipeline</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Documents traités</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{kpis.volumes.total_documents}</div>
                <div className="text-sm text-muted-foreground">
                  {kpis.volumes.total_dossiers} dossiers générés
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Confiance OCR</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">
                  {(kpis.ocr_quality.avg_confidence * 100).toFixed(1)}%
                </div>
                <div className="text-sm text-muted-foreground">
                  {kpis.ocr_quality.low_confidence_pct}% faible confiance
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Taux de succès</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">
                  {((kpis.pipeline_performance.success_count / (kpis.pipeline_performance.success_count + kpis.pipeline_performance.failed_count)) * 100).toFixed(1)}%
                </div>
                <div className="text-sm text-muted-foreground">
                  {kpis.pipeline_performance.failed_count} échecs
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="ocr" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Distribution de confiance</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span>Min</span>
                    <span className="font-mono">{(kpis.ocr_quality.min_confidence * 100).toFixed(1)}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span>P25</span>
                    <span className="font-mono">{(kpis.ocr_quality.p25_confidence * 100).toFixed(1)}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Médiane</span>
                    <span className="font-mono">{(kpis.ocr_quality.p50_confidence * 100).toFixed(1)}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span>P75</span>
                    <span className="font-mono">{(kpis.ocr_quality.p75_confidence * 100).toFixed(1)}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Max</span>
                    <span className="font-mono">{(kpis.ocr_quality.max_confidence * 100).toFixed(1)}%</span>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Documents faible confiance</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-4xl font-bold mb-2">{kpis.ocr_quality.low_confidence_count}</div>
                <div className="text-sm text-muted-foreground">
                  {kpis.ocr_quality.low_confidence_pct}% du total (&lt; 70%)
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="parsing" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Tests extraits</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{kpis.parsing_quality.avg_tests_extraits.toFixed(1)}</div>
                <div className="text-sm text-muted-foreground">Moyenne par document</div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Low confidence</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{kpis.parsing_quality.avg_low_confidence.toFixed(1)}</div>
                <div className="text-sm text-muted-foreground">Lignes / document</div>
              </CardContent>
            </Card>

            <Card className={kpis.parsing_quality.empty_pct > 5 ? "border-red-500" : ""}>
              <CardHeader>
                <CardTitle>Extractions vides</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{kpis.parsing_quality.empty_count}</div>
                <div className="text-sm text-muted-foreground">
                  {kpis.parsing_quality.empty_pct}% du total
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="urgences" className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="border-red-500">
              <CardHeader>
                <CardTitle className="text-lg">U1 Critique</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{kpis.urgence_distribution.u1_count}</div>
                <div className="text-sm text-muted-foreground">
                  {totalUrgences > 0 ? ((kpis.urgence_distribution.u1_count / totalUrgences) * 100).toFixed(1) : 0}%
                </div>
              </CardContent>
            </Card>

            <Card className="border-orange-500">
              <CardHeader>
                <CardTitle className="text-lg">U2 Important</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{kpis.urgence_distribution.u2_count}</div>
                <div className="text-sm text-muted-foreground">
                  {totalUrgences > 0 ? ((kpis.urgence_distribution.u2_count / totalUrgences) * 100).toFixed(1) : 0}%
                </div>
              </CardContent>
            </Card>

            <Card className="border-yellow-500">
              <CardHeader>
                <CardTitle className="text-lg">U3 Différé</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{kpis.urgence_distribution.u3_count}</div>
                <div className="text-sm text-muted-foreground">
                  {totalUrgences > 0 ? ((kpis.urgence_distribution.u3_count / totalUrgences) * 100).toFixed(1) : 0}%
                </div>
              </CardContent>
            </Card>

            <Card className="border-green-500">
              <CardHeader>
                <CardTitle className="text-lg">U0 Standard</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{kpis.urgence_distribution.u0_count}</div>
                <div className="text-sm text-muted-foreground">
                  {totalUrgences > 0 ? ((kpis.urgence_distribution.u0_count / totalUrgences) * 100).toFixed(1) : 0}%
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="pipeline" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Latence moyenne</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">
                  {(kpis.pipeline_performance.avg_runtime_ms / 1000).toFixed(1)}s
                </div>
                <div className="text-sm text-muted-foreground">Temps total</div>
              </CardContent>
            </Card>

            <Card className={kpis.pipeline_performance.p95_runtime_ms > 12000 ? "border-yellow-500" : ""}>
              <CardHeader>
                <CardTitle>Latence P95</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">
                  {(kpis.pipeline_performance.p95_runtime_ms / 1000).toFixed(1)}s
                </div>
                <div className="text-sm text-muted-foreground">95e percentile</div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Pipeline</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-green-600">✓ Succès</span>
                    <span className="font-bold">{kpis.pipeline_performance.success_count}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-red-600">✗ Échecs</span>
                    <span className="font-bold">{kpis.pipeline_performance.failed_count}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
};
