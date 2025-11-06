import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Activity, RefreshCcw, AlertCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useNavigate } from "react-router-dom";

interface RealtimeKPI {
  ts_minute: string;
  volume_docs: number;
  avg_confidence_global: number;
  pass_rate_pct: number;
  repartition_urgence: any;
  error_rate_par_step: any;
  latency_p95_ms: number;
  notifications_sent: number;
  notifications_failed: number;
}

export default function RealtimeKPIs() {
  const [kpis, setKpis] = useState<RealtimeKPI[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();
  const navigate = useNavigate();

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    
    try {
      const { data, error: queryError } = await supabase
        .from('realtime_kpis_v2')
        .select('*')
        .limit(60); // Last 60 minutes

      if (queryError) {
        // Check if it's a permissions error
        if (queryError.code === 'PGRST301' || queryError.message.includes('permission')) {
          setError('Vous n\'avez pas les permissions nécessaires pour voir ces KPIs. Contactez un administrateur pour obtenir le rôle "viewer_kpis".');
        } else {
          throw queryError;
        }
        return;
      }
      
      setKpis(data || []);

    } catch (err) {
      console.error("Erreur de chargement des KPIs:", err);
      toast({
        title: "Erreur",
        description: "Impossible de charger les KPIs en temps réel",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    
    // Auto-refresh every 30 seconds
    const interval = setInterval(fetchData, 30000);
    
    return () => clearInterval(interval);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-background to-secondary/20 p-8">
        <div className="max-w-7xl mx-auto space-y-6">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-background to-secondary/20 p-8">
        <div className="max-w-7xl mx-auto">
          <Card className="border-destructive">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-destructive">
                <AlertCircle className="h-5 w-5" />
                Accès refusé
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-muted-foreground mb-4">{error}</p>
              <Button onClick={() => navigate('/')}>
                Retour à l'accueil
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  // Calculate summary from latest data
  const latestKPI = kpis[0];
  const totalUrgences = latestKPI ? 
    latestKPI.repartition_urgence.U0 + latestKPI.repartition_urgence.U1 + 
    latestKPI.repartition_urgence.U2 + latestKPI.repartition_urgence.U3 : 0;

  const totalErrors = latestKPI ?
    latestKPI.error_rate_par_step.ocr + latestKPI.error_rate_par_step.parsing +
    latestKPI.error_rate_par_step.rules + latestKPI.error_rate_par_step.message : 0;

  return (
    <div className="min-h-screen bg-gradient-to-br from-background to-secondary/20 p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-bold text-foreground mb-2">KPIs Temps Réel</h1>
            <p className="text-muted-foreground">
              Métriques anonymisées agrégées par minute (dernières 24h)
            </p>
          </div>
          <Button onClick={fetchData} variant="outline">
            <RefreshCcw className="h-4 w-4 mr-2" />
            Actualiser
          </Button>
        </div>

        {/* Summary Cards */}
        {latestKPI && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Documents traités</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{latestKPI.volume_docs}</div>
                <p className="text-xs text-muted-foreground">Dernière minute</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Confiance OCR</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {(latestKPI.avg_confidence_global * 100).toFixed(1)}%
                </div>
                <p className="text-xs text-muted-foreground">Moyenne</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Taux de succès</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{latestKPI.pass_rate_pct.toFixed(1)}%</div>
                <p className="text-xs text-muted-foreground">Pipeline complet</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Latence P95</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {(latestKPI.latency_p95_ms / 1000).toFixed(1)}s
                </div>
                <p className="text-xs text-muted-foreground">95e percentile</p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Detailed metrics */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Urgences */}
          <Card>
            <CardHeader>
              <CardTitle>Distribution des urgences</CardTitle>
              <CardDescription>Répartition par niveau de priorité</CardDescription>
            </CardHeader>
            <CardContent>
              {latestKPI && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Badge variant="destructive">U1</Badge>
                      <span className="text-sm">Critique</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{latestKPI.repartition_urgence.U1}</span>
                      <span className="text-xs text-muted-foreground">
                        ({totalUrgences > 0 ? ((latestKPI.repartition_urgence.U1 / totalUrgences) * 100).toFixed(0) : 0}%)
                      </span>
                    </div>
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Badge className="bg-orange-500">U2</Badge>
                      <span className="text-sm">Important</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{latestKPI.repartition_urgence.U2}</span>
                      <span className="text-xs text-muted-foreground">
                        ({totalUrgences > 0 ? ((latestKPI.repartition_urgence.U2 / totalUrgences) * 100).toFixed(0) : 0}%)
                      </span>
                    </div>
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Badge className="bg-yellow-500">U3</Badge>
                      <span className="text-sm">Différé</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{latestKPI.repartition_urgence.U3}</span>
                      <span className="text-xs text-muted-foreground">
                        ({totalUrgences > 0 ? ((latestKPI.repartition_urgence.U3 / totalUrgences) * 100).toFixed(0) : 0}%)
                      </span>
                    </div>
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary">U0</Badge>
                      <span className="text-sm">Standard</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{latestKPI.repartition_urgence.U0}</span>
                      <span className="text-xs text-muted-foreground">
                        ({totalUrgences > 0 ? ((latestKPI.repartition_urgence.U0 / totalUrgences) * 100).toFixed(0) : 0}%)
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Errors */}
          <Card>
            <CardHeader>
              <CardTitle>Erreurs par étape</CardTitle>
              <CardDescription>Nombre d'erreurs dans le pipeline</CardDescription>
            </CardHeader>
            <CardContent>
              {latestKPI && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm">OCR</span>
                    <Badge variant={latestKPI.error_rate_par_step.ocr > 0 ? "destructive" : "secondary"}>
                      {latestKPI.error_rate_par_step.ocr}
                    </Badge>
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <span className="text-sm">Parsing</span>
                    <Badge variant={latestKPI.error_rate_par_step.parsing > 0 ? "destructive" : "secondary"}>
                      {latestKPI.error_rate_par_step.parsing}
                    </Badge>
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <span className="text-sm">Règles</span>
                    <Badge variant={latestKPI.error_rate_par_step.rules > 0 ? "destructive" : "secondary"}>
                      {latestKPI.error_rate_par_step.rules}
                    </Badge>
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <span className="text-sm">Message</span>
                    <Badge variant={latestKPI.error_rate_par_step.message > 0 ? "destructive" : "secondary"}>
                      {latestKPI.error_rate_par_step.message}
                    </Badge>
                  </div>

                  <div className="pt-2 border-t">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">Total</span>
                      <Badge variant={totalErrors > 0 ? "destructive" : "secondary"}>
                        {totalErrors}
                      </Badge>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Notifications */}
        {latestKPI && (
          <Card>
            <CardHeader>
              <CardTitle>Notifications</CardTitle>
              <CardDescription>État des notifications envoyées</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <div className="text-2xl font-bold text-green-600">
                    {latestKPI.notifications_sent}
                  </div>
                  <p className="text-sm text-muted-foreground">Envoyées</p>
                </div>
                <div>
                  <div className="text-2xl font-bold text-red-600">
                    {latestKPI.notifications_failed}
                  </div>
                  <p className="text-sm text-muted-foreground">Échecs</p>
                </div>
                <div>
                  <div className="text-2xl font-bold">
                    {latestKPI.notifications_sent + latestKPI.notifications_failed > 0 
                      ? ((latestKPI.notifications_sent / (latestKPI.notifications_sent + latestKPI.notifications_failed)) * 100).toFixed(1)
                      : 0}%
                  </div>
                  <p className="text-sm text-muted-foreground">Taux de succès</p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Security notice */}
        <Card className="border-blue-500 bg-blue-50 dark:bg-blue-950">
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <Activity className="h-4 w-4" />
              Sécurité & Conformité
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            <p>✓ Aucune donnée personnelle (PII/PHI) n'est exposée dans cette vue</p>
            <p>✓ Les identifiants de documents sont hashés</p>
            <p>✓ Les métriques sont agrégées par minute</p>
            <p>✓ Accès restreint au rôle "viewer_kpis"</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
