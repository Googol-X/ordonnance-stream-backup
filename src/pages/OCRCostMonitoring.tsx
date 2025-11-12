import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { DollarSign, FileText, AlertCircle, TrendingUp, RefreshCw, Activity } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import Header from "@/components/Header";

interface OCRUsage {
  month_period: string;
  document_count: number;
  free_tier_remaining: number;
  cost_usd: number;
  provider: string;
  usage_percentage: number;
  status: string;
}

interface SystemAlert {
  alert_id: string;
  alert_type: string;
  severity: string;
  message: string;
  created_at_utc: string;
  metadata: any;
  metadata_json?: any;
}

export default function OCRCostMonitoring() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [usage, setUsage] = useState<OCRUsage | null>(null);
  const [alerts, setAlerts] = useState<SystemAlert[]>([]);
  const { toast } = useToast();

  useEffect(() => {
    loadOCRData();
  }, []);

  const loadOCRData = async () => {
    try {
      setLoading(true);

      // Récupérer l'utilisation via la vue HDS
      const { data: usageData, error: usageError } = await supabase
        .from("hds_kpis_ocr_summary")
        .select("*")
        .eq("provider", "google")
        .maybeSingle();

      if (usageError) throw usageError;

      setUsage(usageData || {
        month_period: new Date().toISOString().split('T')[0],
        document_count: 0,
        free_tier_remaining: 1000,
        cost_usd: 0,
        provider: 'google',
        usage_percentage: 0,
        status: 'OK'
      });

      // Récupérer les alertes OCR non résolues
      const { data: alertsData } = await supabase
        .from("system_alerts")
        .select("*")
        .in("alert_type", [
          'ocr_cost_80_percent',
          'ocr_cost_90_percent',
          'ocr_cost_95_percent',
          'ocr_cost_100_percent',
          'ocr_cost_exceeded'
        ])
        .eq("resolved", false)
        .order("created_at_utc", { ascending: false })
        .limit(5);

      setAlerts(alertsData || []);
    } catch (error: any) {
      console.error("Error loading OCR data:", error);
      toast({
        title: "Erreur de chargement",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const triggerManualCheck = async () => {
    try {
      setRefreshing(true);
      toast({ title: "🔍 Vérification en cours...", description: "Analyse de l'utilisation OCR" });

      const { data, error } = await supabase.functions.invoke('ocr-cost-monitor');

      if (error) throw error;

      toast({
        title: "✅ Vérification terminée",
        description: data.message || "Monitoring OCR effectué avec succès",
      });

      await loadOCRData();
    } catch (error: any) {
      console.error("Error triggering manual check:", error);
      toast({
        title: "Erreur",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setRefreshing(false);
    }
  };

  const getProgressColor = () => {
    if (!usage) return "";
    if (usage.usage_percentage < 80) return "bg-green-500";
    if (usage.usage_percentage < 90) return "bg-yellow-500";
    if (usage.usage_percentage < 100) return "bg-orange-500";
    return "bg-red-500";
  };

  const getSeverityColor = (severity: string): "default" | "destructive" => {
    switch (severity) {
      case 'critical': return 'destructive';
      default: return 'default';
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <Activity className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />
      
      <div className="container mx-auto p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold">Monitoring des Coûts OCR</h1>
            <p className="text-muted-foreground">Google Vision API - Suivi mensuel HDS</p>
          </div>
          <div className="flex gap-2">
            <Button onClick={triggerManualCheck} disabled={refreshing} variant="outline">
              <RefreshCw className={`h-4 w-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
              Vérifier
            </Button>
            <Badge variant="outline" className="h-10 px-4 flex items-center">
              Google Vision
            </Badge>
          </div>
        </div>

        {/* Stats Overview */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Documents traités</CardTitle>
              <FileText className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{usage?.document_count || 0}</div>
              <p className="text-xs text-muted-foreground">Ce mois-ci</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Quota gratuit restant</CardTitle>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{usage?.free_tier_remaining || 1000}</div>
              <p className="text-xs text-muted-foreground">Sur 1000 documents/mois</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Coût estimé</CardTitle>
              <DollarSign className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">${usage?.cost_usd.toFixed(2) || '0.00'}</div>
              <p className="text-xs text-muted-foreground">
                ~€{((usage?.cost_usd || 0) * 0.95).toFixed(2)} EUR
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Utilisation</CardTitle>
              <AlertCircle className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{Math.round(usage?.usage_percentage || 0)}%</div>
              <Progress value={usage?.usage_percentage || 0} className={`mt-2 ${getProgressColor()}`} />
            </CardContent>
          </Card>
        </div>

        {/* Usage Progress */}
        <Card>
          <CardHeader>
            <CardTitle>Progression mensuelle</CardTitle>
            <CardDescription>
              Utilisation du quota gratuit Google Vision API (1000 documents/mois)
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span>Progression</span>
                <span className="font-bold">{usage?.document_count || 0} / 1000</span>
              </div>
              <Progress value={usage?.usage_percentage || 0} className="h-4" />
            </div>

            {usage && usage.usage_percentage >= 80 && (
              <Alert variant={usage.usage_percentage >= 100 ? "destructive" : "default"}>
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  {usage.usage_percentage >= 100
                    ? `⚠️ Quota gratuit dépassé ! Coût estimé: $${usage.cost_usd.toFixed(2)}`
                    : `⚠️ ${Math.round(usage.usage_percentage)}% du quota gratuit atteint`}
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>

        {/* Active Alerts */}
        {alerts.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Alertes actives</CardTitle>
              <CardDescription>Alertes de coûts OCR non résolues</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {alerts.map((alert) => (
                  <Alert key={alert.alert_id} variant={getSeverityColor(alert.severity)}>
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>
                      <div className="flex items-center justify-between">
                        <span>{alert.message}</span>
                        <Badge variant={getSeverityColor(alert.severity)}>
                          {alert.severity}
                        </Badge>
                      </div>
                    </AlertDescription>
                  </Alert>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Cost Breakdown */}
        <Card>
          <CardHeader>
            <CardTitle>Détails de tarification</CardTitle>
            <CardDescription>Google Vision API - OCR Text Detection</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between p-3 bg-green-50 dark:bg-green-950 rounded-lg">
                <span className="font-medium">0-1000 documents/mois</span>
                <span className="font-bold text-green-600 dark:text-green-400">GRATUIT</span>
              </div>
              <div className="flex justify-between p-3 bg-secondary rounded-lg">
                <span>1001-5000 documents/mois</span>
                <span className="font-medium">$1.50 / 1000 (~$0.0015 / doc)</span>
              </div>
              <div className="flex justify-between p-3 bg-secondary rounded-lg">
                <span>5001+ documents/mois</span>
                <span className="font-medium">Tarifs dégressifs disponibles</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* HDS Compliance Info */}
        <Card className="border-primary">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-primary" />
              Conformité HDS
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 text-sm">
              <p>✅ Tracking automatique de l'utilisation OCR</p>
              <p>✅ Alertes graduelles (80%, 90%, 95%, 100%)</p>
              <p>✅ Audit logging de toutes les alertes coûts</p>
              <p>✅ Monitoring horaire via cron job</p>
              <p>✅ Calcul précis des coûts en temps réel</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
