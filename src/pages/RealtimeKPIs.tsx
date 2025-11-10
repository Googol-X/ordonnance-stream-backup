import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Activity, RefreshCcw, AlertCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useNavigate } from "react-router-dom";

interface RealtimeKPIV2 {
  total_documents: number;
  total_dossiers_patient: number;
  avg_confidence_global: number;
  min_confidence: number;
  max_confidence: number;
  median_confidence: number;
  avg_tests_extraits: number;
  avg_low_confidence: number;
  pipeline_success: number;
  pipeline_failed: number;
  timeout_count: number;
  total_runs: number;
  pipeline_timeout_rate: number;
  avg_total_runtime_ms: number;
  p95_runtime_ms: number;
  urgence_u1_count: number;
  urgence_u2_count: number;
  urgence_u3_count: number;
  urgence_u0_count: number;
}

export default function RealtimeKPIs() {
  const [kpi, setKpi] = useState<RealtimeKPIV2 | null>(null);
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
        .single();

      if (queryError) {
        // Check if it's a permissions error
        if (queryError.code === 'PGRST301' || queryError.message.includes('permission')) {
          setError('Vous n\'avez pas les permissions nécessaires pour voir ces KPIs.');
        } else {
          throw queryError;
        }
        return;
      }
      
      setKpi(data);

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

  // Calculate summary
  const totalUrgences = kpi ? 
    kpi.urgence_u0_count + kpi.urgence_u1_count + 
    kpi.urgence_u2_count + kpi.urgence_u3_count : 0;

  const successRate = kpi && kpi.total_runs > 0 
    ? ((kpi.pipeline_success / kpi.total_runs) * 100) 
    : 0;

  return (
    <div className="min-h-screen bg-gradient-to-br from-background to-secondary/20 p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-bold text-foreground mb-2">KPIs Pipeline - Vue d'ensemble</h1>
            <p className="text-muted-foreground">
              Métriques globales agrégées - Tous les documents traités
            </p>
          </div>
          <Button onClick={fetchData} variant="outline">
            <RefreshCcw className="h-4 w-4 mr-2" />
            Actualiser
          </Button>
        </div>

        {/* Summary Cards */}
        {kpi && (
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Documents traités</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{kpi.total_documents}</div>
                <p className="text-xs text-muted-foreground">Total</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Confiance OCR</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {(kpi.avg_confidence_global * 100).toFixed(1)}%
                </div>
                <p className="text-xs text-muted-foreground">Moyenne</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Taux de succès</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{successRate.toFixed(1)}%</div>
                <p className="text-xs text-muted-foreground">Pipeline complet</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Timeout Rate</CardTitle>
              </CardHeader>
              <CardContent>
                <div className={`text-2xl font-bold ${(kpi.pipeline_timeout_rate || 0) > 5 ? 'text-destructive' : ''}`}>
                  {(kpi.pipeline_timeout_rate || 0).toFixed(2)}%
                </div>
                <p className="text-xs text-muted-foreground">
                  {kpi.timeout_count} / {kpi.total_runs}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Latence P95</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {((kpi.p95_runtime_ms || 0) / 1000).toFixed(1)}s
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
              {kpi && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Badge variant="destructive">U1</Badge>
                      <span className="text-sm">Critique</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{kpi.urgence_u1_count}</span>
                      <span className="text-xs text-muted-foreground">
                        ({totalUrgences > 0 ? ((kpi.urgence_u1_count / totalUrgences) * 100).toFixed(0) : 0}%)
                      </span>
                    </div>
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Badge className="bg-orange-500">U2</Badge>
                      <span className="text-sm">Important</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{kpi.urgence_u2_count}</span>
                      <span className="text-xs text-muted-foreground">
                        ({totalUrgences > 0 ? ((kpi.urgence_u2_count / totalUrgences) * 100).toFixed(0) : 0}%)
                      </span>
                    </div>
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Badge className="bg-yellow-500">U3</Badge>
                      <span className="text-sm">Différé</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{kpi.urgence_u3_count}</span>
                      <span className="text-xs text-muted-foreground">
                        ({totalUrgences > 0 ? ((kpi.urgence_u3_count / totalUrgences) * 100).toFixed(0) : 0}%)
                      </span>
                    </div>
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary">U0</Badge>
                      <span className="text-sm">Standard</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{kpi.urgence_u0_count}</span>
                      <span className="text-xs text-muted-foreground">
                        ({totalUrgences > 0 ? ((kpi.urgence_u0_count / totalUrgences) * 100).toFixed(0) : 0}%)
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Performance metrics */}
          <Card>
            <CardHeader>
              <CardTitle>Performance Pipeline</CardTitle>
              <CardDescription>Métriques de temps d'exécution</CardDescription>
            </CardHeader>
            <CardContent>
              {kpi && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm">Succès</span>
                    <Badge variant="secondary" className="bg-green-100 text-green-800">
                      {kpi.pipeline_success}
                    </Badge>
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <span className="text-sm">Échecs</span>
                    <Badge variant={kpi.pipeline_failed > 0 ? "destructive" : "secondary"}>
                      {kpi.pipeline_failed}
                    </Badge>
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <span className="text-sm">Timeouts</span>
                    <Badge variant={kpi.timeout_count > 0 ? "destructive" : "secondary"}>
                      {kpi.timeout_count}
                    </Badge>
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <span className="text-sm">Runtime moyen</span>
                    <Badge variant="outline">
                      {((kpi.avg_total_runtime_ms || 0) / 1000).toFixed(1)}s
                    </Badge>
                  </div>

                  <div className="pt-2 border-t">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">Tests extraits (moy)</span>
                      <Badge variant="outline">
                        {(kpi.avg_tests_extraits || 0).toFixed(1)}
                      </Badge>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Confidence metrics */}
        {kpi && (
          <Card>
            <CardHeader>
              <CardTitle>Confidence OCR</CardTitle>
              <CardDescription>Distribution de la confiance d'extraction</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-4 gap-4">
                <div>
                  <div className="text-2xl font-bold">
                    {(kpi.avg_confidence_global * 100).toFixed(1)}%
                  </div>
                  <p className="text-sm text-muted-foreground">Moyenne</p>
                </div>
                <div>
                  <div className="text-2xl font-bold">
                    {(kpi.min_confidence * 100).toFixed(1)}%
                  </div>
                  <p className="text-sm text-muted-foreground">Minimum</p>
                </div>
                <div>
                  <div className="text-2xl font-bold">
                    {(kpi.max_confidence * 100).toFixed(1)}%
                  </div>
                  <p className="text-sm text-muted-foreground">Maximum</p>
                </div>
                <div>
                  <div className="text-2xl font-bold">
                    {(kpi.median_confidence * 100).toFixed(1)}%
                  </div>
                  <p className="text-sm text-muted-foreground">Médiane</p>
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
            <p>✓ Les métriques sont agrégées globalement</p>
            <p>✓ Vue accessible en lecture publique</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
