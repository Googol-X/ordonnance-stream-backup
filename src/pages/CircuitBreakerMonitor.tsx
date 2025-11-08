import { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RefreshCw, Power, CheckCircle, XCircle, AlertCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface CircuitStatus {
  breaker_name: string;
  status: "CLOSED" | "OPEN" | "HALF_OPEN";
  failure_count: number;
  last_failure_at: string | null;
  last_success_at: string | null;
  opened_at: string | null;
  threshold_failures: number;
  reset_timeout_seconds: number;
  metadata_json?: any;
}

interface CircuitMetrics {
  total: number;
  closed: number;
  open: number;
  half_open: number;
}

export default function CircuitBreakerMonitor() {
  const [circuits, setCircuits] = useState<CircuitStatus[]>([]);
  const [metrics, setMetrics] = useState<CircuitMetrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [resetting, setResetting] = useState<string | null>(null);

  const fetchStatus = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("circuit-breaker-status", {
        body: { action: "status" }
      });

      if (error) throw error;

      setCircuits(data.circuits || []);
      setMetrics(data.metrics || null);
    } catch (error) {
      console.error("Error fetching circuit status:", error);
      toast.error("Erreur lors du chargement des circuits");
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (componentName: string) => {
    setResetting(componentName);
    try {
      const { data, error } = await supabase.functions.invoke("circuit-breaker-status", {
        body: { action: "reset", component: componentName }
      });

      if (error) throw error;

      toast.success(`Circuit ${componentName} réinitialisé`);
      await fetchStatus();
    } catch (error) {
      console.error("Error resetting circuit:", error);
      toast.error(`Erreur lors de la réinitialisation de ${componentName}`);
    } finally {
      setResetting(null);
    }
  };

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 10000); // Refresh every 10s
    return () => clearInterval(interval);
  }, []);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "CLOSED":
        return <Badge className="bg-green-500"><CheckCircle className="w-3 h-3 mr-1" />CLOSED</Badge>;
      case "OPEN":
        return <Badge variant="destructive"><XCircle className="w-3 h-3 mr-1" />OPEN</Badge>;
      case "HALF_OPEN":
        return <Badge variant="secondary"><AlertCircle className="w-3 h-3 mr-1" />HALF_OPEN</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "—";
    return new Date(dateString).toLocaleString("fr-FR");
  };

  const getHealthScore = () => {
    if (!metrics) return 0;
    if (metrics.total === 0) return 100;
    return Math.round((metrics.closed / metrics.total) * 100);
  };

  const healthScore = getHealthScore();

  return (
    <div className="min-h-screen bg-background p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-4xl font-bold text-foreground">Circuit Breaker Monitor</h1>
            <p className="text-muted-foreground mt-2">
              Surveillance et gestion des circuit breakers du pipeline
            </p>
          </div>
          <Button onClick={fetchStatus} disabled={loading}>
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`} />
            Actualiser
          </Button>
        </div>

        {/* Métriques globales */}
        {metrics && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">Score de santé</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{healthScore}%</div>
                <p className="text-xs text-muted-foreground mt-1">
                  {metrics.closed}/{metrics.total} circuits fermés
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium flex items-center">
                  <CheckCircle className="w-4 h-4 mr-2 text-green-500" />
                  CLOSED
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{metrics.closed}</div>
                <p className="text-xs text-muted-foreground mt-1">Circuits normaux</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium flex items-center">
                  <XCircle className="w-4 h-4 mr-2 text-destructive" />
                  OPEN
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{metrics.open}</div>
                <p className="text-xs text-muted-foreground mt-1">Circuits ouverts</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium flex items-center">
                  <AlertCircle className="w-4 h-4 mr-2 text-orange-500" />
                  HALF_OPEN
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{metrics.half_open}</div>
                <p className="text-xs text-muted-foreground mt-1">En récupération</p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Alerte si des circuits sont ouverts */}
        {metrics && metrics.open > 0 && (
          <Alert variant="destructive">
            <XCircle className="h-4 w-4" />
            <AlertDescription>
              <strong>Attention:</strong> {metrics.open} circuit(s) ouvert(s) détecté(s). 
              Les composants affectés sont en mode fail-fast et refusent les requêtes.
            </AlertDescription>
          </Alert>
        )}

        {/* Tableau des circuits */}
        <Card>
          <CardHeader>
            <CardTitle>État des circuits</CardTitle>
            <CardDescription>
              Liste de tous les circuit breakers et leur statut actuel
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Composant</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead className="text-right">Échecs</TableHead>
                  <TableHead className="text-right">Seuil</TableHead>
                  <TableHead>Dernier échec</TableHead>
                  <TableHead>Dernier succès</TableHead>
                  <TableHead>Timeout reset</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {circuits.map((circuit) => (
                  <TableRow key={circuit.breaker_name}>
                    <TableCell className="font-medium">{circuit.breaker_name}</TableCell>
                    <TableCell>{getStatusBadge(circuit.status)}</TableCell>
                    <TableCell className="text-right">
                      <span className={circuit.failure_count >= circuit.threshold_failures ? "text-destructive font-semibold" : ""}>
                        {circuit.failure_count}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">{circuit.threshold_failures}</TableCell>
                    <TableCell className="text-sm">{formatDate(circuit.last_failure_at)}</TableCell>
                    <TableCell className="text-sm">{formatDate(circuit.last_success_at)}</TableCell>
                    <TableCell className="text-sm">{circuit.reset_timeout_seconds}s</TableCell>
                    <TableCell className="text-right">
                      {circuit.status !== "CLOSED" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleReset(circuit.breaker_name)}
                          disabled={resetting === circuit.breaker_name}
                        >
                          <Power className="w-3 h-3 mr-1" />
                          Reset
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {circuits.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                      Aucun circuit breaker configuré
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {/* Informations sur le fonctionnement */}
        <Card>
          <CardHeader>
            <CardTitle>Fonctionnement du circuit breaker</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>
              <strong className="text-green-600">● CLOSED (fermé):</strong> Circuit normal, toutes les requêtes passent.
            </div>
            <div>
              <strong className="text-destructive">● OPEN (ouvert):</strong> Circuit ouvert après {" "}
              {circuits[0]?.threshold_failures || 5} échecs consécutifs. Toutes les requêtes sont immédiatement rejetées (fail-fast).
            </div>
            <div>
              <strong className="text-orange-600">● HALF_OPEN (semi-ouvert):</strong> Test de récupération après timeout. 
              La prochaine requête détermine si le circuit se ferme (succès) ou se réouvre (échec).
            </div>
            <p className="mt-4 text-muted-foreground">
              Le circuit breaker protège le système contre les cascades de pannes en isolant automatiquement les composants défaillants.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
